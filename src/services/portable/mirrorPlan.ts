// Pure planning for the PDF mirror: which PDF each live note should have in a
// destination folder, and what to do to get there. Loads under `node --test`.
import type { FolderMetadata, NoteMetadata } from '../../types/note';
import { firstFreePath, folderSegments, pathKey, PDF_EXTENSION, sanitizeComponent } from './fileNames.ts';

/** What the destination reported right after OpenNotes wrote a file. */
export interface FileIdentity {
  size: number;
  /** Modification time in ms, or null when the storage provider does not report one. */
  modified: number | null;
}

export interface MirrorEntry extends FileIdentity {
  path: string;
  /** Identifies the note content the PDF was rendered from (see contentKey). */
  content: string;
}

/**
 * Everything OpenNotes wrote to one destination. Only files listed here (with
 * a matching identity) are ever replaced, moved or deleted.
 */
export interface MirrorManifest {
  version: 1;
  entries: Record<string, MirrorEntry>;
  /**
   * Paths being written when the app last stopped. Owned by OpenNotes; a write
   * that failed also records what it left behind in `partial`.
   */
  pending: Record<string, string>;
  /** What a failed write left at its pending path; owned only while it still matches. */
  partial: Record<string, FileIdentity>;
  /** Directories OpenNotes created. Only these are removed, and only when empty. */
  directories: string[];
}

export function emptyManifest(): MirrorManifest {
  return { version: 1, entries: {}, pending: {}, partial: {}, directories: [] };
}

export type MirrorAction =
  | { kind: 'export'; noteId: string; path: string; content: string; replacing?: MirrorEntry }
  | { kind: 'move'; noteId: string; from: MirrorEntry; path: string }
  | { kind: 'remove'; noteId: string; entry: MirrorEntry };

export interface MirrorPlan {
  /** Target path for every live note. */
  paths: Map<string, string>;
  /** Removals first, then moves, then exports; see the engine for why. */
  actions: MirrorAction[];
}

/**
 * The note's PDF content key: everything in its metadata that can change the
 * rendered pages, plus its body file stamp. Title, folder, cover and
 * timestamps are excluded, so renaming or moving a note moves its PDF instead
 * of rendering it again. Fields added to NoteMetadata later count as content
 * by default, which errs toward re-rendering.
 */
export function contentKey(note: NoteMetadata, bodyStamp: string): string {
  const {
    id: _id, title: _title, folderId: _folder, createdAt: _created, updatedAt: _updated, trashedAt: _trashed,
    thumbnailUri: _thumb, thumbnailVersion: _thumbVersion, customCoverUri: _cover, pdfUri, ...rest
  } = note;
  const fields = Object.keys(rest).sort().map(key => [key, (rest as Record<string, unknown>)[key]]);
  return JSON.stringify([bodyStamp, !!pdfUri, fields]);
}

/** Exact (NFC) match, so a title whose letter case changed gets a new path. */
function baseMatches(path: string, directory: string[], base: string): boolean {
  const normalized = path.normalize('NFC');
  const prefix = directory.length ? `${directory.join('/')}/` : '';
  if (!normalized.startsWith(prefix)) return false;
  const leaf = normalized.slice(prefix.length);
  if (leaf.includes('/')) return false;
  if (leaf === `${base}${PDF_EXTENSION}`) return true;
  const numbered = leaf.match(/^(.*) \(([0-9]+)\)\.pdf$/);
  return !!numbered && numbered[1] === base && Number(numbered[2]) >= 2;
}

/**
 * Assigns each live note a path and lists the actions to reach it.
 *
 * Stability: a note keeps its current path while its folder and sanitized
 * title still produce it, even when that path is a numbered duplicate. Only
 * new, renamed or moved notes pick a path, in creation order, taking the
 * lowest free number. So renaming one "Lecture" never renames another.
 *
 * `blocked` holds path keys occupied by files OpenNotes does not own.
 */
export function planMirror(input: {
  notes: NoteMetadata[];
  folders: FolderMetadata[];
  manifest: MirrorManifest;
  contents: Map<string, string>;
  blocked: ReadonlySet<string>;
}): MirrorPlan {
  const { notes, folders, manifest, contents, blocked } = input;
  const live = notes.filter(note => !note.trashedAt && contents.has(note.id));
  const liveIds = new Set(live.map(note => note.id));
  const taken = new Set(blocked);
  const paths = new Map<string, string>();
  const segments = new Map<string | null, string[]>();
  const directoryOf = (folderId: string | null) => {
    if (!segments.has(folderId)) segments.set(folderId, folderSegments(folders, folderId));
    return segments.get(folderId)!;
  };
  const wanted = new Map(live.map(note => [note.id, {
    directory: directoryOf(note.folderId),
    base: sanitizeComponent(note.title),
  }]));

  const ordered = [...live].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  for (const note of ordered) {
    const entry = manifest.entries[note.id];
    const want = wanted.get(note.id)!;
    if (!entry || !baseMatches(entry.path, want.directory, want.base)) continue;
    const key = pathKey(entry.path);
    if (taken.has(key)) continue;
    taken.add(key);
    paths.set(note.id, entry.path);
  }
  for (const note of ordered) {
    if (paths.has(note.id)) continue;
    const want = wanted.get(note.id)!;
    const path = firstFreePath(want.directory, want.base, PDF_EXTENSION, taken);
    taken.add(pathKey(path));
    paths.set(note.id, path);
  }

  const removes: MirrorAction[] = [];
  const moves: MirrorAction[] = [];
  const exports: MirrorAction[] = [];
  for (const [noteId, entry] of Object.entries(manifest.entries)) {
    if (!liveIds.has(noteId)) removes.push({ kind: 'remove', noteId, entry });
  }
  for (const note of ordered) {
    const path = paths.get(note.id)!;
    const entry = manifest.entries[note.id];
    const content = contents.get(note.id)!;
    if (!entry) {
      exports.push({ kind: 'export', noteId: note.id, path, content });
    } else if (entry.content === content) {
      if (entry.path !== path) moves.push({ kind: 'move', noteId: note.id, from: entry, path });
    } else {
      exports.push({ kind: 'export', noteId: note.id, path, content, replacing: entry });
    }
  }
  return { paths, actions: [...removes, ...moves, ...exports] };
}

/** True when the destination still holds exactly the file OpenNotes wrote. */
export function sameIdentity(recorded: FileIdentity, current: FileIdentity | null): boolean {
  if (!current || current.size !== recorded.size) return false;
  return recorded.modified === null || current.modified === null || recorded.modified === current.modified;
}

/** Parent directories of a relative file path, shallowest first ("a", "a/b"). */
export function parentDirectories(path: string): string[] {
  const parts = path.split('/').slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
}

/** Normalizes a stored manifest. Untrusted: it may be from an older build or damaged. */
export function parseManifest(raw: string | null): MirrorManifest {
  if (!raw) return emptyManifest();
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return emptyManifest(); }
  if (!value || typeof value !== 'object' || (value as { version?: unknown }).version !== 1) return emptyManifest();
  const source = value as Partial<MirrorManifest>;
  const entries: Record<string, MirrorEntry> = {};
  for (const [id, entry] of Object.entries(source.entries ?? {})) {
    const e = entry as Partial<MirrorEntry>;
    if (typeof e?.path === 'string' && typeof e.content === 'string' && Number.isFinite(e.size) &&
        (e.modified === null || Number.isFinite(e.modified))) {
      entries[id] = { path: e.path, content: e.content, size: e.size as number, modified: e.modified as number | null };
    }
  }
  const pending: Record<string, string> = {};
  for (const [id, path] of Object.entries(source.pending ?? {})) if (typeof path === 'string') pending[id] = path;
  const partial: Record<string, FileIdentity> = {};
  for (const [id, value] of Object.entries(source.partial ?? {})) {
    const left = value as Partial<FileIdentity> | null;
    if (pending[id] && Number.isFinite(left?.size) && (left!.modified === null || Number.isFinite(left!.modified))) {
      partial[id] = { size: left!.size as number, modified: left!.modified as number | null };
    }
  }
  const directories = Array.isArray(source.directories)
    ? source.directories.filter((dir): dir is string => typeof dir === 'string') : [];
  return { version: 1, entries, pending, partial, directories };
}
