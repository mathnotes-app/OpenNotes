import { removeVoiceNotes } from '../notebookTools/voiceStorage';
import { forgetAnnotationVisibility } from '../notebookTools/annotationVisibility';
import { forgetZoomLock } from './zoomLockStore';
import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import type { BackgroundType, GridSpacing, LineSpacing, NoteMetadata } from '../types/note';
import { LEGACY_PAGE_SIZE, type NotePageSize } from '../utils/pageSize';
import { noteId as makeNoteId } from '../utils/id';
import { t } from '../i18n';
import { createPromiseQueue } from '../utils/promiseQueue';
import { catalogStore } from './catalogEnv';
import { pruneTombstones, type Catalog } from './catalogStore';
import { withNoteMoved } from './folderTree';
import { laterTimestamp } from '../utils/timestamps';
import { deleteBody, readBody, writeBody, type BodyReadResult } from './noteBodyStorage';
import { deletePdfForNote } from './pdfStorage';
import { deleteImagesForNote } from './imageInsertStorage';
import { deleteTrashedPagesForNotes } from './pageTrashStore';
import { createPageThumbnail, THUMBNAIL_VERSION } from './thumbnailService';
import { signalNoteSaved } from './portable/mirrorSignals';
import { deleteIndex } from '../search/indexStore';

/** Serialize cloud application with editor body saves and reads. */
export const noteIO = createPromiseQueue();

type BodySavedListener = (id: string, data: SerializedNotebookData) => void;
const bodySavedListeners = new Set<BodySavedListener>();

/** Called after every successful body save, with the data that reached disk. */
export function subscribeToBodySaves(listener: BodySavedListener): () => void {
  bodySavedListeners.add(listener);
  return () => bodySavedListeners.delete(listener);
}

export function readSavedNote(id: string): Promise<[NoteMetadata | null, BodyReadResult]> {
  return noteIO.enqueue(() => Promise.all([getNote(id), readBody(id)]));
}

export async function listAllMetadata(): Promise<NoteMetadata[]> {
  const catalog = await catalogStore.getCatalog();
  return catalog.notes.filter(n => !n.trashedAt);
}

export async function listNotes(folderId: string | null): Promise<NoteMetadata[]> {
  const all = await listAllMetadata();
  return all.filter((n) => (n.folderId ?? null) === folderId);
}

export async function getNote(id: string): Promise<NoteMetadata | null> {
  const catalog = await catalogStore.getCatalog();
  return catalog.notes.find((n) => n.id === id && !n.trashedAt) ?? null;
}

export async function createNote(opts: {
  folderId?: string | null;
  title?: string;
  backgroundType?: BackgroundType;
  lineSpacing?: LineSpacing;
  /** Left out for a page restored from a note made before square sizes, which keeps its spacing. */
  gridSpacing?: GridSpacing;
  pageSize?: NotePageSize;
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
    ...(opts.gridSpacing ? { gridSpacing: opts.gridSpacing } : {}),
    pageSize: opts.pageSize ?? LEGACY_PAGE_SIZE,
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
      updatedAt: laterTimestamp(current.updatedAt, Date.now()),
    };
    return {
      ...catalog,
      notes: [updated, ...catalog.notes.filter((n) => n.id !== id)],
    };
  });
  // When the note was missing the mutator returned null, the catalog is
  // unchanged, and this find comes back empty.
  return next.notes.find((n) => n.id === id && !n.trashedAt) ?? null;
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
      const uri = await createPageThumbnail(page, note, note.pdfUri, 0, () => epoch !== thumbnailEpoch);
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
  signalNoteSaved(id);
  bodySavedListeners.forEach(listener => listener(id, data));
  return { ok: true, metadata: meta };
}

/** Moves a note into a live folder or the root. Throws FolderHierarchyError if the folder is gone. */
export async function moveNote(id: string, folderId: string | null): Promise<NoteMetadata | null> {
  const next = await catalogStore.mutate((catalog) => withNoteMoved(catalog, id, folderId, new Date().toISOString()));
  return next.notes.find((n) => n.id === id && !n.trashedAt) ?? null;
}

export async function renameNote(id: string, title: string): Promise<NoteMetadata | null> {
  return updateMetadata(id, { title: title.trim() || t.common.untitled });
}

export async function setNoteBackground(
  id: string,
  backgroundType: BackgroundType,
  pdfUri: string | null,
  pageSize?: NotePageSize,
): Promise<NoteMetadata | null> {
  thumbnailRevisions.set(id, (thumbnailRevisions.get(id) ?? 0) + 1);
  return updateMetadata(id, { backgroundType, pdfUri, thumbnailVersion: undefined, ...(pageSize ? { pageSize } : {}) });
}

export async function setNoteLineSpacing(id: string, lineSpacing: LineSpacing): Promise<NoteMetadata | null> {
  thumbnailRevisions.set(id, (thumbnailRevisions.get(id) ?? 0) + 1);
  return updateMetadata(id, { lineSpacing, thumbnailVersion: undefined });
}

export async function setNoteGridSpacing(id: string, gridSpacing: GridSpacing): Promise<NoteMetadata | null> {
  thumbnailRevisions.set(id, (thumbnailRevisions.get(id) ?? 0) + 1);
  return updateMetadata(id, { gridSpacing, thumbnailVersion: undefined });
}

/** Changes the paper size. `gridSpacing` is the square size in use, kept so squares stay the same physical size. */
export async function setNotePageSize(id: string, pageSize: NotePageSize, gridSpacing?: GridSpacing): Promise<NoteMetadata | null> {
  thumbnailRevisions.set(id, (thumbnailRevisions.get(id) ?? 0) + 1);
  return updateMetadata(id, { pageSize, ...(gridSpacing ? { gridSpacing } : {}), thumbnailVersion: undefined });
}

/** Removes every file stored for a note, its deleted pages in Trash included. Callers serialize through noteIO. */
export async function deleteNoteFiles(id: string): Promise<void> {
  await Promise.all([deleteBody(id), deletePdfForNote(id), deleteImagesForNote(id), removeVoiceNotes(id), forgetAnnotationVisibility(id),
    forgetZoomLock(id), deleteTrashedPagesForNotes([id]), deleteIndex(id)]);
}

export async function deleteNote(id: string): Promise<void> {
  await deleteNotes([id]);
}

/**
 * Permanently deletes notes in one catalog write. `alsoApply` runs in the same
 * mutation, so related catalog changes (removing the folders they were purged
 * with) land atomically with the deletions.
 */
export async function deleteNotes(ids: string[], alsoApply?: (catalog: Catalog) => Catalog | null): Promise<void> {
  // Remove the catalog entries first so the notes disappear from the library
  // even if a file delete fails; the body delete prevents the recovery scan
  // from resurrecting them. Tombstones are what allow backup sync to delete
  // the mirrored copies - files merely missing locally are never propagated.
  const now = new Date().toISOString();
  const removed = new Set(ids);
  await catalogStore.mutate((catalog) => {
    const deletedNoteIds = pruneTombstones(catalog.deletedNoteIds, now);
    for (const id of ids) deletedNoteIds[id] = now;
    const next = { ...catalog, notes: catalog.notes.filter((n) => !removed.has(n.id)), deletedNoteIds };
    return alsoApply?.(next) ?? next;
  });
  for (const id of ids) await noteIO.enqueue(() => deleteNoteFiles(id));
}
