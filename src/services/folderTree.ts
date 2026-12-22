// Pure folder-hierarchy logic over the catalog. Like catalogStore.ts this
// module must load under plain `node --test`, so it only has type imports.
//
// Model: every folder has a parentId (null = library root). A folder or note
// is "live" when it has no trashedAt. Items trashed in one operation share the
// exact same trashedAt string; that shared stamp is what groups a trashed
// folder with the contents that went to Trash with it, so they list, restore
// and purge as one unit.
import type { FolderMetadata, NoteMetadata } from '../types/note';
import type { Catalog } from './catalogStore.ts';
import { laterTimestamp } from '../utils/timestamps.ts';

export type FolderDeleteMode = 'keep-contents' | 'trash-contents';

export interface FolderTreeRow {
  folder: FolderMetadata;
  depth: number;
}

export interface TrashEntry {
  id: string;
  title: string;
  folder: boolean;
  /** For folders: notes and subfolders that went to Trash with it. */
  noteCount?: number;
  folderCount?: number;
  /** For notes: deleted pages of this note that are also in Trash. */
  trashedPageCount?: number;
  /** Set for a deleted page; `title` is then its note's title. */
  page?: {
    pageNumber: number;
    noteId: string;
    /** 'trash' when its note is in Trash too, 'gone' when the note no longer exists. */
    note: 'live' | 'trash' | 'gone';
  };
}

export class FolderHierarchyError extends Error {
  readonly reason: 'cycle' | 'missing-target' | 'missing-folder';
  constructor(reason: FolderHierarchyError['reason']) {
    super(reason === 'cycle'
      ? 'A folder cannot be moved into itself or one of its subfolders'
      : reason === 'missing-target' ? 'The destination folder no longer exists' : 'The folder no longer exists');
    this.name = 'FolderHierarchyError';
    this.reason = reason;
  }
}

function isLive(item: { trashedAt?: string }): boolean {
  return !item.trashedAt;
}

export function liveFolderExists(catalog: Catalog, id: string | null): boolean {
  return id !== null && catalog.folders.some((f) => f.id === id && isLive(f));
}

function childrenByParent(folders: FolderMetadata[]): Map<string | null, FolderMetadata[]> {
  const map = new Map<string | null, FolderMetadata[]>();
  for (const folder of folders) {
    const list = map.get(folder.parentId);
    if (list) list.push(folder);
    else map.set(folder.parentId, [folder]);
  }
  return map;
}

/** Ids of every folder below `id` (not including it). Cycle-safe. */
export function descendantFolderIds(folders: FolderMetadata[], id: string): Set<string> {
  const children = childrenByParent(folders);
  const found = new Set<string>();
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const child of children.get(current) ?? []) {
      if (child.id === id || found.has(child.id)) continue;
      found.add(child.id);
      stack.push(child.id);
    }
  }
  return found;
}

/** `id` plus every folder below it. */
export function subtreeFolderIds(folders: FolderMetadata[], id: string): Set<string> {
  return new Set([id, ...descendantFolderIds(folders, id)]);
}

/** Folders from the root down to `id` (inclusive). Stops at a missing parent or a cycle. */
export function folderPath(folders: FolderMetadata[], id: string): FolderMetadata[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: FolderMetadata[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path;
}

/** Folder depth at which the breadcrumb trail appears; above it the back button says it all. */
const BREADCRUMB_MIN_DEPTH = 2;

/**
 * Ancestors for a folder screen's breadcrumb trail, given `folderPath` of the
 * open folder. Empty for a top-level folder, whose back button already names
 * the library. The open folder itself is left out: the header title shows it.
 */
export function breadcrumbAncestors(path: FolderMetadata[]): FolderMetadata[] {
  return path.length >= BREADCRUMB_MIN_DEPTH ? path.slice(0, -1) : [];
}

/**
 * Depth-first rows for tree displays. Sibling order follows the input order,
 * so callers sort first. Folders whose parent is not in the list are shown at
 * the root so nothing is ever unreachable.
 */
export function flattenFolderTree(folders: FolderMetadata[]): FolderTreeRow[] {
  const ids = new Set(folders.map((f) => f.id));
  const children = childrenByParent(folders);
  const rows: FolderTreeRow[] = [];
  const visited = new Set<string>();
  // Iterative depth-first walk: catalogs are untrusted input (restored
  // backups, damaged files), and recursion would overflow on a deep chain.
  const visit = (root: FolderMetadata) => {
    const stack: FolderTreeRow[] = [{ folder: root, depth: 0 }];
    while (stack.length > 0) {
      const row = stack.pop()!;
      if (visited.has(row.folder.id)) continue;
      visited.add(row.folder.id);
      rows.push(row);
      const kids = children.get(row.folder.id) ?? [];
      for (let i = kids.length - 1; i >= 0; i--) stack.push({ folder: kids[i], depth: row.depth + 1 });
    }
  };
  for (const folder of folders) {
    if (folder.parentId === null || !ids.has(folder.parentId)) visit(folder);
  }
  // Anything left is part of a parent cycle; surface it rather than hide it.
  for (const folder of folders) visit(folder);
  return rows;
}

export interface FolderContents {
  notes: number;
  folders: number;
}

/** Direct live children of every folder, keyed by folder id. */
export function directContentCounts(folders: FolderMetadata[], notes: NoteMetadata[]): Map<string, FolderContents> {
  const counts = new Map<string, FolderContents>();
  const entry = (id: string) => {
    let value = counts.get(id);
    if (!value) counts.set(id, value = { notes: 0, folders: 0 });
    return value;
  };
  for (const folder of folders) if (isLive(folder) && folder.parentId) entry(folder.parentId).folders += 1;
  for (const note of notes) if (isLive(note) && note.folderId) entry(note.folderId).notes += 1;
  return counts;
}

/** Every live note and folder below `id`, at any depth. */
export function recursiveContentCounts(folders: FolderMetadata[], notes: NoteMetadata[], id: string): FolderContents {
  const scope = subtreeFolderIds(folders.filter(isLive), id);
  return {
    folders: scope.size - 1,
    notes: notes.filter((n) => isLive(n) && n.folderId !== null && scope.has(n.folderId)).length,
  };
}

export function withFolderCreated(catalog: Catalog, folder: FolderMetadata): Catalog {
  if (folder.parentId !== null && !liveFolderExists(catalog, folder.parentId)) {
    throw new FolderHierarchyError('missing-target');
  }
  return { ...catalog, folders: [folder, ...catalog.folders.filter((f) => f.id !== folder.id)] };
}

/** Returns null when the folder is already there (no change). Throws on invalid moves. */
export function withFolderMoved(catalog: Catalog, id: string, parentId: string | null, now: string): Catalog | null {
  const folder = catalog.folders.find((f) => f.id === id && isLive(f));
  if (!folder) throw new FolderHierarchyError('missing-folder');
  if (folder.parentId === parentId) return null;
  if (parentId !== null && !liveFolderExists(catalog, parentId)) throw new FolderHierarchyError('missing-target');
  if (parentId !== null && subtreeFolderIds(catalog.folders, id).has(parentId)) throw new FolderHierarchyError('cycle');
  const moved: FolderMetadata = { ...folder, parentId, updatedAt: now };
  return { ...catalog, folders: [moved, ...catalog.folders.filter((f) => f.id !== id)] };
}

/** Moves a live note into a live folder (or the root). Returns null when nothing changes. */
export function withNoteMoved(catalog: Catalog, id: string, folderId: string | null, now: string): Catalog | null {
  const note = catalog.notes.find((n) => n.id === id && isLive(n));
  if (!note) return null;
  if (note.folderId === folderId) return null;
  if (folderId !== null && !liveFolderExists(catalog, folderId)) throw new FolderHierarchyError('missing-target');
  const moved: NoteMetadata = { ...note, folderId, updatedAt: laterTimestamp(note.updatedAt, Date.parse(now)) };
  return { ...catalog, notes: [moved, ...catalog.notes.filter((n) => n.id !== id)] };
}

/**
 * Moves a folder to Trash.
 * - keep-contents: its live notes and subfolders move up to its parent.
 * - trash-contents: everything live below it goes to Trash with it, sharing
 *   its trashedAt so the whole subtree restores as one unit.
 */
export function withFolderTrashed(catalog: Catalog, id: string, mode: FolderDeleteMode, trashedAt: string): Catalog | null {
  const folder = catalog.folders.find((f) => f.id === id && isLive(f));
  if (!folder) return null;
  if (mode === 'keep-contents') {
    return {
      ...catalog,
      folders: catalog.folders.map((f) => {
        if (f.id === id) return { ...f, trashedAt };
        return f.parentId === id && isLive(f) ? { ...f, parentId: folder.parentId } : f;
      }),
      notes: catalog.notes.map((n) => n.folderId === id && isLive(n) ? { ...n, folderId: folder.parentId } : n),
    };
  }
  const subtree = subtreeFolderIds(catalog.folders.filter(isLive), id);
  return {
    ...catalog,
    folders: catalog.folders.map((f) => subtree.has(f.id) && isLive(f) ? { ...f, trashedAt } : f),
    notes: catalog.notes.map((n) => n.folderId !== null && subtree.has(n.folderId) && isLive(n) ? { ...n, trashedAt } : n),
  };
}

/** The folders and notes trashed together with folder `id` (folder ids include `id`). */
export function trashBundle(catalog: Catalog, id: string): { folderIds: Set<string>; noteIds: Set<string> } {
  const noteIds = new Set<string>();
  const stamp = catalog.folders.find((f) => f.id === id && f.trashedAt)?.trashedAt;
  if (!stamp) return { folderIds: new Set(), noteIds };
  const folderIds = subtreeFolderIds(catalog.folders.filter((f) => f.trashedAt === stamp), id);
  for (const note of catalog.notes) {
    if (note.trashedAt === stamp && note.folderId !== null && folderIds.has(note.folderId)) noteIds.add(note.id);
  }
  return { folderIds, noteIds };
}

/** Top-level Trash entries; items trashed together with a folder are listed under it. */
export function listTrashEntries(catalog: Catalog): TrashEntry[] {
  const byId = new Map(catalog.folders.map((f) => [f.id, f]));
  const bundledWithParent = (stamp: string, parentId: string | null) =>
    parentId !== null && byId.get(parentId)?.trashedAt === stamp;
  const folders: TrashEntry[] = catalog.folders
    .filter((f) => f.trashedAt && !bundledWithParent(f.trashedAt, f.parentId))
    .map((f) => {
      const bundle = trashBundle(catalog, f.id);
      return { id: f.id, title: f.name, folder: true, noteCount: bundle.noteIds.size, folderCount: bundle.folderIds.size - 1 };
    });
  const notes: TrashEntry[] = catalog.notes
    .filter((n) => n.trashedAt && !bundledWithParent(n.trashedAt, n.folderId))
    .map((n) => ({ id: n.id, title: n.title, folder: false }));
  return [...folders, ...notes];
}

function untrashed<T extends { trashedAt?: string }>(item: T): T {
  const { trashedAt: _removed, ...rest } = item;
  return rest as T;
}

/**
 * Restores a Trash entry to where it was. When its original folder is gone or
 * still in Trash, it is restored to the library root instead.
 */
export function withTrashRestored(catalog: Catalog, entry: Pick<TrashEntry, 'id' | 'folder'>): Catalog | null {
  if (!entry.folder) {
    const note = catalog.notes.find((n) => n.id === entry.id && n.trashedAt);
    if (!note) return null;
    const folderId = liveFolderExists(catalog, note.folderId) ? note.folderId : null;
    return {
      ...catalog,
      notes: catalog.notes.map((n) => n.id === entry.id ? { ...untrashed(n), folderId } : n),
    };
  }
  const folder = catalog.folders.find((f) => f.id === entry.id && f.trashedAt);
  if (!folder) return null;
  const { folderIds, noteIds } = trashBundle(catalog, entry.id);
  const parentId = liveFolderExists(catalog, folder.parentId) ? folder.parentId : null;
  return {
    ...catalog,
    folders: catalog.folders.map((f) => {
      if (f.id === entry.id) return { ...untrashed(f), parentId };
      return folderIds.has(f.id) ? untrashed(f) : f;
    }),
    notes: catalog.notes.map((n) => noteIds.has(n.id) ? untrashed(n) : n),
  };
}

/**
 * Removes the folders of a purged bundle. Notes are deleted separately (they
 * own files); anything that still points at a removed folder - items trashed
 * on their own earlier - is re-pointed at the root so it stays restorable.
 */
export function withFoldersPurged(catalog: Catalog, folderIds: Set<string>): Catalog | null {
  if (!catalog.folders.some((f) => folderIds.has(f.id))) return null;
  return {
    ...catalog,
    folders: catalog.folders
      .filter((f) => !folderIds.has(f.id))
      .map((f) => f.parentId !== null && folderIds.has(f.parentId) ? { ...f, parentId: null } : f),
    notes: catalog.notes.map((n) => n.folderId !== null && folderIds.has(n.folderId) ? { ...n, folderId: null } : n),
  };
}

/**
 * Repairs hierarchy damage on load (a partial restore, an older app version,
 * an edited catalog): dangling parents, parent cycles, and live items inside
 * a trashed folder all move to the root so every live item stays reachable.
 */
export function repairFolderHierarchy(catalog: Catalog): { catalog: Catalog; changed: boolean } {
  const byId = new Map(catalog.folders.map((f) => [f.id, f]));
  const rootIds = new Set<string>();
  for (const folder of catalog.folders) {
    if (folder.parentId === null) continue;
    const parent = byId.get(folder.parentId);
    if (!parent || folder.parentId === folder.id || (isLive(folder) && !isLive(parent))) rootIds.add(folder.id);
  }
  // Break cycles in linear time: walk up from each folder until reaching a
  // folder already known to end at the root. A folder revisited on the
  // current walk closes a loop and is moved to the root.
  const settled = new Set<string>(rootIds);
  for (const folder of catalog.folders) {
    const path: string[] = [];
    const onPath = new Set<string>();
    let current: FolderMetadata | undefined = folder;
    while (current && current.parentId !== null && !settled.has(current.id)) {
      if (onPath.has(current.id)) {
        rootIds.add(current.id);
        break;
      }
      onPath.add(current.id);
      path.push(current.id);
      current = byId.get(current.parentId);
    }
    for (const id of path) settled.add(id);
  }
  const trashedFolderIds = new Set(catalog.folders.filter((f) => !isLive(f)).map((f) => f.id));
  const strandedNotes = catalog.notes.some((n) => isLive(n) && n.folderId !== null && trashedFolderIds.has(n.folderId));
  if (rootIds.size === 0 && !strandedNotes) return { catalog, changed: false };
  return {
    changed: true,
    catalog: {
      ...catalog,
      folders: catalog.folders.map((f) => rootIds.has(f.id) ? { ...f, parentId: null } : f),
      notes: catalog.notes.map((n) =>
        isLive(n) && n.folderId !== null && trashedFolderIds.has(n.folderId) ? { ...n, folderId: null } : n),
    },
  };
}
