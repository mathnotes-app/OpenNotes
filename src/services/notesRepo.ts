import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import type { BackgroundType, LineSpacing, NoteMetadata } from '../types/note';
import { paperBackgroundType } from '../utils/paperSpacing';
import { noteId as makeNoteId } from '../utils/id';
import { t } from '../i18n';
import { createPromiseQueue } from '../utils/promiseQueue';
import { catalogStore } from './catalogEnv';
import { pruneTombstones } from './catalogStore';
import { deleteBody, readBody, writeBody, type BodyReadResult } from './noteBodyStorage';
import { deletePdfForNote } from './pdfStorage';
import { deleteImagesForNote } from './imageInsertStorage';
import { deleteRecordingFile, deleteRecordingsForNote } from './audioStorage';
import { normalizeRecordings, type VoiceRecording } from '../utils/voiceNotes';
import { createPageThumbnail, THUMBNAIL_VERSION } from './thumbnailService';
import { expiredTrashIds, isTrashed, sortTrash } from '../utils/trashPolicy';

/** Serialize cloud application with editor body saves and reads. */
export const noteIO = createPromiseQueue();

export function readSavedNote(id: string): Promise<[NoteMetadata | null, BodyReadResult]> {
  return noteIO.enqueue(() => Promise.all([getNote(id), readBody(id)]));
}

/** Every note in the library, excluding Recently Deleted. */
export async function listAllMetadata(): Promise<NoteMetadata[]> {
  const catalog = await catalogStore.getCatalog();
  return catalog.notes.filter(note => !isTrashed(note));
}

/** Notes in Recently Deleted, most recently deleted first. */
export async function listTrashedNotes(): Promise<NoteMetadata[]> {
  const catalog = await catalogStore.getCatalog();
  return sortTrash(catalog.notes.filter(isTrashed));
}

export async function listNotes(folderId: string | null): Promise<NoteMetadata[]> {
  const all = await listAllMetadata();
  return all.filter((n) => (n.folderId ?? null) === folderId);
}

export async function getNote(id: string): Promise<NoteMetadata | null> {
  const catalog = await catalogStore.getCatalog();
  return catalog.notes.find((n) => n.id === id) ?? null;
}

export async function createNote(opts: {
  folderId?: string | null;
  title?: string;
  backgroundType?: BackgroundType;
  lineSpacing?: LineSpacing;
} = {}): Promise<NoteMetadata> {
  const now = new Date().toISOString();
  const meta: NoteMetadata = {
    id: makeNoteId(),
    title: opts.title ?? t.common.untitled,
    folderId: opts.folderId ?? null,
    createdAt: now,
    updatedAt: now,
    backgroundType: opts.backgroundType ?? 'plain',
    lineSpacing: opts.lineSpacing ?? 'standard',
    pdfUri: null,
    thumbnailUri: null,
  };
  await catalogStore.mutate((catalog) => ({
    ...catalog,
    notes: [meta, ...catalog.notes.filter((n) => n.id !== meta.id)],
  }));
  return meta;
}

export async function updateMetadata(
  id: string,
  patch: Partial<Omit<NoteMetadata, 'id' | 'createdAt'>>,
): Promise<NoteMetadata | null> {
  const next = await catalogStore.mutate((catalog) => {
    const current = catalog.notes.find((n) => n.id === id);
    if (!current) return null;
    const updated: NoteMetadata = {
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: new Date(Math.max(Date.parse(current.updatedAt) + 1 || 0, Date.now())).toISOString(),
    };
    return {
      ...catalog,
      notes: [updated, ...catalog.notes.filter((n) => n.id !== id)],
    };
  });
  // When the note was missing the mutator returned null, the catalog is
  // unchanged, and this find comes back empty.
  return next.notes.find((n) => n.id === id) ?? null;
}

export async function readNoteBody(id: string): Promise<BodyReadResult> {
  return readBody(id);
}

const pendingThumbnails = new Map<string, { revision: number; updatedAt: string; promise: Promise<string | null> }>();
const thumbnailRevisions = new Map<string, number>();
let thumbnailEpoch = 0;

/** Stop queued library rendering from competing with an open editor. */
export function cancelThumbnailRepairs(): void {
  thumbnailEpoch++;
  pendingThumbnails.clear();
}

/** Repairs legacy covers without rewriting bodies or changing library order. */
export function getNoteThumbnail(note: NoteMetadata, force = false): Promise<string | null> {
  if (!force && note.thumbnailUri && note.thumbnailVersion === THUMBNAIL_VERSION) return Promise.resolve(note.thumbnailUri);
  const revision = thumbnailRevisions.get(note.id) ?? 0;
  const epoch = thumbnailEpoch;
  const pending = pendingThumbnails.get(note.id);
  if (pending && pending.revision === revision && pending.updatedAt === note.updatedAt) return pending.promise;
  const token = { revision, updatedAt: note.updatedAt, promise: null as unknown as Promise<string | null> };
  const repair = (async () => {
    try {
      const body = await readBody(note.id);
      if (body.kind === 'unreadable' || (body.kind === 'missing' && note.thumbnailUri)) return note.thumbnailUri;
      const page = body.kind === 'ok' ? body.data.pages[0] : {
        id: 'thumbnail-blank', title: 'Page 1', data: '{"pages":{}}', rotation: 0,
        pageType: note.pdfUri ? 'pdf' as const : undefined, pdfPageNumber: note.pdfUri ? 1 : undefined,
      };
      const uri = await createPageThumbnail(page, paperBackgroundType(note.backgroundType, note.lineSpacing), note.pdfUri, 0,
        () => epoch !== thumbnailEpoch);
      if (!uri) return note.thumbnailUri;
      let currentUri = note.thumbnailUri;
      await catalogStore.mutate(catalog => {
        const current = catalog.notes.find(candidate => candidate.id === note.id);
        currentUri = current?.thumbnailUri ?? null;
        if (!current || epoch !== thumbnailEpoch || current.updatedAt !== note.updatedAt || (thumbnailRevisions.get(note.id) ?? 0) !== revision ||
            (!force && current.thumbnailUri && current.thumbnailVersion === THUMBNAIL_VERSION)) return null;
        currentUri = uri;
        return { ...catalog, notes: catalog.notes.map(candidate => candidate.id === note.id
          ? { ...candidate, thumbnailUri: uri, thumbnailVersion: THUMBNAIL_VERSION } : candidate) };
      });
      return currentUri;
    } catch (error) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn('[Thumbnail] generation failed', error);
      return note.thumbnailUri;
    } finally {
      if (pendingThumbnails.get(note.id) === token) pendingThumbnails.delete(note.id);
    }
  })();
  token.promise = repair;
  pendingThumbnails.set(note.id, token);
  return repair;
}

export async function saveNoteBody(
  id: string,
  data: SerializedNotebookData,
): Promise<{ ok: boolean; metadata: NoteMetadata | null }> {
  return noteIO.enqueue(() => saveNoteBodyLocked(id, data));
}

async function saveNoteBodyLocked(
  id: string,
  data: SerializedNotebookData,
): Promise<{ ok: boolean; metadata: NoteMetadata | null }> {
  // Invalidate in-flight library renders before changing the body, including
  // when two saves happen in the same clock millisecond.
  thumbnailRevisions.set(id, (thumbnailRevisions.get(id) ?? 0) + 1);
  const ok = await writeBody(id, data);
  if (!ok) {
    // The body did not reach disk; leave the metadata (updatedAt, thumbnail)
    // pointing at the last version that actually persisted.
    return { ok: false, metadata: null };
  }
  // Rendering dense ink for every autosave competes with Pencil input. Keep
  // the last cover until the library regenerates it from the saved body.
  const meta = await updateMetadata(id, {
    thumbnailVersion: undefined,
  });
  return { ok: true, metadata: meta };
}

export async function moveNote(id: string, folderId: string | null): Promise<NoteMetadata | null> {
  return updateMetadata(id, { folderId });
}

export async function renameNote(id: string, title: string): Promise<NoteMetadata | null> {
  return updateMetadata(id, { title: title.trim() || t.common.untitled });
}

export async function setNoteBackground(
  id: string,
  backgroundType: BackgroundType,
  pdfUri: string | null,
): Promise<NoteMetadata | null> {
  thumbnailRevisions.set(id, (thumbnailRevisions.get(id) ?? 0) + 1);
  return updateMetadata(id, { backgroundType, pdfUri, thumbnailVersion: undefined });
}

export async function setNoteLineSpacing(id: string, lineSpacing: LineSpacing): Promise<NoteMetadata | null> {
  thumbnailRevisions.set(id, (thumbnailRevisions.get(id) ?? 0) + 1);
  return updateMetadata(id, { lineSpacing, thumbnailVersion: undefined });
}

async function deleteNoteFiles(id: string): Promise<void> {
  await Promise.all([deleteBody(id), deletePdfForNote(id), deleteImagesForNote(id), deleteRecordingsForNote(id)]);
}

/** Applies a change to a note's recordings against the latest catalog, so concurrent edits are not lost. */
async function updateRecordings(
  id: string, change: (recordings: VoiceRecording[]) => VoiceRecording[],
): Promise<NoteMetadata | null> {
  const next = await catalogStore.mutate((catalog) => {
    const current = catalog.notes.find((n) => n.id === id);
    if (!current) return null;
    const recordings = normalizeRecordings(change([...(current.recordings ?? [])]));
    const { recordings: _old, ...rest } = current;
    const updated: NoteMetadata = {
      ...rest,
      ...(recordings ? { recordings } : {}),
      updatedAt: new Date(Math.max(Date.parse(current.updatedAt) + 1 || 0, Date.now())).toISOString(),
    };
    return { ...catalog, notes: [updated, ...catalog.notes.filter((n) => n.id !== id)] };
  });
  return next.notes.find((n) => n.id === id) ?? null;
}

export async function addRecording(id: string, recording: VoiceRecording): Promise<NoteMetadata | null> {
  return updateRecordings(id, recordings => [...recordings.filter(r => r.id !== recording.id), recording]);
}

/** Removes the recording from the note, then its audio file. Ink keeps its times but no longer syncs. */
export async function removeRecording(id: string, recordingId: string): Promise<NoteMetadata | null> {
  const updated = await updateRecordings(id, recordings => recordings.filter(r => r.id !== recordingId));
  await deleteRecordingFile(id, recordingId).catch(error => {
    if (__DEV__) console.warn('[notesRepo] recording delete failed', error);
  });
  return updated;
}

/**
 * Moves notes to Recently Deleted. Files stay on disk and the note stays in
 * the catalog, so backup, iCloud Drive and the recovery scan all leave it
 * alone. Trash state is local: updatedAt is not bumped, so nothing re-uploads.
 */
async function trashNotes(select: (note: NoteMetadata) => boolean): Promise<void> {
  const now = new Date().toISOString();
  await catalogStore.mutate((catalog) => {
    if (!catalog.notes.some(note => !isTrashed(note) && select(note))) return null;
    return {
      ...catalog,
      notes: catalog.notes.map(note => !isTrashed(note) && select(note) ? { ...note, trashedAt: now } : note),
    };
  });
}

export async function trashNote(id: string): Promise<void> {
  await trashNotes(note => note.id === id);
}

/** Brings a note back from Recently Deleted to where it was (root if its folder is gone). */
export async function restoreNote(id: string): Promise<NoteMetadata | null> {
  const next = await catalogStore.mutate((catalog) => {
    const current = catalog.notes.find(note => note.id === id);
    if (!current || !isTrashed(current)) return null;
    const folderExists = current.folderId === null || catalog.folders.some(folder => folder.id === current.folderId);
    const { trashedAt: _, ...restored } = current;
    return {
      ...catalog,
      notes: catalog.notes.map(note => note.id === id ? { ...restored, folderId: folderExists ? current.folderId : null } : note),
    };
  });
  return next.notes.find(note => note.id === id) ?? null;
}

/**
 * Permanently deletes a note. Remove the catalog entry first so the note
 * disappears from the library even if a file delete fails; the body delete
 * prevents the recovery scan from resurrecting it. The tombstone is what
 * allows backup sync to delete the mirrored copy - files merely missing
 * locally are never propagated.
 */
export async function purgeNotes(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const targets = new Set(ids);
  const now = new Date().toISOString();
  await catalogStore.mutate((catalog) => {
    const deletedNoteIds = pruneTombstones(catalog.deletedNoteIds, now);
    for (const id of targets) deletedNoteIds[id] = now;
    return {
      ...catalog,
      notes: catalog.notes.filter((n) => !targets.has(n.id)),
      deletedNoteIds,
    };
  });
  await noteIO.enqueue(() => Promise.all([...targets].map(deleteNoteFiles)));
}

export async function purgeNote(id: string): Promise<void> {
  await purgeNotes([id]);
}

export async function emptyTrash(): Promise<void> {
  const trashed = await listTrashedNotes();
  await purgeNotes(trashed.map(note => note.id));
}

/** Removes notes whose Recently Deleted retention has run out. */
export async function purgeExpiredTrash(nowIso = new Date().toISOString()): Promise<void> {
  const catalog = await catalogStore.getCatalog();
  await purgeNotes(expiredTrashIds(catalog.notes, nowIso));
}

/** Moves every note in a folder to Recently Deleted. */
export async function trashAllNotesInFolder(folderId: string): Promise<void> {
  await trashNotes(note => note.folderId === folderId);
}

export async function orphanNotesInFolder(folderId: string): Promise<void> {
  await catalogStore.mutate((catalog) => {
    if (!catalog.notes.some((n) => n.folderId === folderId)) return null;
    return {
      ...catalog,
      notes: catalog.notes.map((n) =>
        n.folderId === folderId ? { ...n, folderId: null } : n,
      ),
    };
  });
}
