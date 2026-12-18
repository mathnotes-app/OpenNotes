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

/** Whether `id` may be moved under `targetParentId` (null = root) among live folders. */
export function canMoveFolder(folders: FolderMetadata[], id: string, targetParentId: string | null): boolean {
  if (targetParentId === null) return true;
  if (targetParentId === id) return false;
  if (!folders.some((f) => f.id === targetParentId && isLive(f))) return false;
  return !descendantFolderIds(folders, id).has(targetParentId);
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
  const visit = (folder: FolderMetadata, depth: number) => {
    if (visited.has(folder.id)) return;
    visited.add(folder.id);
    rows.push({ folder, depth });
    for (const child of children.get(folder.id) ?? []) visit(child, depth + 1);
  };
  for (const folder of folders) {
    if (folder.parentId === null || !ids.has(folder.parentId)) visit(folder, 0);
  }
  // Anything left is part of a parent cycle; surface it rather than hide it.
  for (const folder of folders) visit(folder, 0);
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
  const live = folders.filter(isLive);
  const below = descendantFolderIds(live, id);
  const scope = new Set([id, ...below]);
  return {
    folders: below.size,
    notes: notes.filter((n) => isLive(n) && n.folderId !== null && scope.has(n.folderId)).length,
  };
}

export function withFolderCreated(catalog: Catalog, folder: FolderMetadata): Catalog {
  if (folder.parentId !== null && !catalog.folders.some((f) => f.id === folder.parentId && isLive(f))) {
    throw new FolderHierarchyError('missing-target');
  }
  return { ...catalog, folders: [folder, ...catalog.folders.filter((f) => f.id !== folder.id)] };
}

/** Returns null when the folder is already there (no change). Throws on invalid moves. */
export function withFolderMoved(catalog: Catalog, id: string, parentId: string | null, now: string): Catalog | null {
  const folder = catalog.folders.find((f) => f.id === id && isLive(f));
  if (!folder) throw new FolderHierarchyError('missing-folder');
  if (folder.parentId === parentId) return null;
  if (parentId !== null && !catalog.folders.some((f) => f.id === parentId && isLive(f))) {
    throw new FolderHierarchyError('missing-target');
  }
  if (!canMoveFolder(catalog.folders, id, parentId)) throw new FolderHierarchyError('cycle');
  const moved: FolderMetadata = { ...folder, parentId, updatedAt: now };
  return { ...catalog, folders: [moved, ...catalog.folders.filter((f) => f.id !== id)] };
}

/** Moves a live note into a live folder (or the root). Returns null when nothing changes. */
export function withNoteMoved(catalog: Catalog, id: string, folderId: string | null, now: string): Catalog | null {
  const note = catalog.notes.find((n) => n.id === id && isLive(n));
  if (!note) return null;
  if (note.folderId === folderId) return null;
  if (folderId !== null && !catalog.folders.some((f) => f.id === folderId && isLive(f))) {
    throw new FolderHierarchyError('missing-target');
  }
  const later = new Date(Math.max(Date.parse(note.updatedAt) + 1 || 0, Date.parse(now))).toISOString();
  const moved: NoteMetadata = { ...note, folderId, updatedAt: later };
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
  const live = catalog.folders.filter(isLive);
  const subtree = new Set([id, ...descendantFolderIds(live, id)]);
  return {
    ...catalog,
    folders: catalog.folders.map((f) => subtree.has(f.id) && isLive(f) ? { ...f, trashedAt } : f),
    notes: catalog.notes.map((n) => n.folderId !== null && subtree.has(n.folderId) && isLive(n) ? { ...n, trashedAt } : n),
  };
}

/** The folders and notes trashed together with folder `id` (folder ids include `id`). */
export function trashBundle(catalog: Catalog, id: string): { folderIds: Set<string>; noteIds: Set<string> } {
  const folderIds = new Set<string>();
  const noteIds = new Set<string>();
  const root = catalog.folders.find((f) => f.id === id && f.trashedAt);
  if (!root) return { folderIds, noteIds };
  const stamp = root.trashedAt;
  const children = childrenByParent(catalog.folders);
  const stack = [root];
  folderIds.add(root.id);
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const child of children.get(current.id) ?? []) {
      if (child.trashedAt !== stamp || folderIds.has(child.id)) continue;
      folderIds.add(child.id);
      stack.push(child);
    }
  }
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

function liveFolderExists(catalog: Catalog, id: string | null): boolean {
  return id !== null && catalog.folders.some((f) => f.id === id && isLive(f));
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
  // Break cycles: walk up from each folder; a revisit means a loop, and the
  // folder where the loop closes is moved to the root.
  for (const folder of catalog.folders) {
    const seen = new Set<string>();
    let current: FolderMetadata | undefined = folder;
    while (current && current.parentId !== null && !rootIds.has(current.id)) {
      if (seen.has(current.id)) {
        rootIds.add(current.id);
        break;
      }
      seen.add(current.id);
      current = byId.get(current.parentId);
    }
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
