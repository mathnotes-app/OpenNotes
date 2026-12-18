import type { FolderMetadata } from '../types/note';
import { folderId as makeFolderId } from '../utils/id';
import { catalogStore } from './catalogEnv';
import { withFolderCreated, withFolderMoved, withFolderTrashed, type FolderDeleteMode } from './folderTree';

export type { FolderDeleteMode } from './folderTree';

export async function listFolders(): Promise<FolderMetadata[]> {
  const catalog = await catalogStore.getCatalog();
  return catalog.folders.filter(f => !f.trashedAt);
}

export async function getFolder(id: string): Promise<FolderMetadata | null> {
  const catalog = await catalogStore.getCatalog();
  return catalog.folders.find((f) => f.id === id && !f.trashedAt) ?? null;
}

/** Creates a folder at the root or inside a live parent. Throws FolderHierarchyError if the parent is gone. */
export async function createFolder(name: string, parentId: string | null = null): Promise<FolderMetadata> {
  const now = new Date().toISOString();
  const meta: FolderMetadata = {
    id: makeFolderId(),
    name: name.trim() || 'New Folder',
    parentId,
    createdAt: now,
    updatedAt: now,
  };
  await catalogStore.mutate((catalog) => withFolderCreated(catalog, meta));
  return meta;
}

export async function renameFolder(id: string, name: string): Promise<FolderMetadata | null> {
  const next = await catalogStore.mutate((catalog) => {
    const current = catalog.folders.find((f) => f.id === id);
    if (!current) return null;
    const updated: FolderMetadata = {
      ...current,
      name: name.trim() || current.name,
      updatedAt: new Date().toISOString(),
    };
    return {
      ...catalog,
      folders: [updated, ...catalog.folders.filter((f) => f.id !== id)],
    };
  });
  // When the folder was missing the mutator returned null, the catalog is
  // unchanged, and this find comes back empty.
  return next.folders.find((f) => f.id === id && !f.trashedAt) ?? null;
}

/**
 * Moves a folder (with everything inside it) under another folder or to the
 * root. Throws FolderHierarchyError for a move into itself or a descendant,
 * or when either folder no longer exists.
 */
export async function moveFolder(id: string, parentId: string | null): Promise<void> {
  await catalogStore.mutate((catalog) => withFolderMoved(catalog, id, parentId, new Date().toISOString()));
}

/** Moves a folder to the recoverable Trash; see withFolderTrashed for what happens to its contents. */
export async function deleteFolder(id: string, mode: FolderDeleteMode): Promise<void> {
  const trashedAt = new Date().toISOString();
  await catalogStore.mutate((catalog) => withFolderTrashed(catalog, id, mode, trashedAt));
}
