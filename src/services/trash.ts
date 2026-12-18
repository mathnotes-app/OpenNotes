import { catalogStore } from './catalogEnv';
import { deleteNote, deleteNotes, noteIO } from './notesRepo';
import { listTrashEntries, trashBundle, withFoldersPurged, withTrashRestored, type TrashEntry } from './folderTree';

export function trashNote(id: string) {
  return noteIO.enqueue(() => catalogStore.mutate(c => ({
    ...c, notes: c.notes.map(n => n.id === id ? { ...n, trashedAt: new Date().toISOString() } : n),
  })));
}

export async function listTrash(): Promise<TrashEntry[]> {
  return listTrashEntries(await catalogStore.getCatalog());
}

/**
 * Restores a Trash entry (with everything trashed together with it), or
 * permanently deletes it. Restored items return to their original folder, or
 * to the library root when that folder is gone or still in Trash.
 */
export async function changeTrash(item: Pick<TrashEntry, 'id' | 'folder'>, purge: boolean): Promise<void> {
  if (!purge) {
    await catalogStore.mutate(c => withTrashRestored(c, item));
    return;
  }
  const catalog = await catalogStore.getCatalog();
  if (!item.folder) {
    if (catalog.notes.some(n => n.id === item.id && n.trashedAt)) await deleteNote(item.id);
    return;
  }
  const { folderIds, noteIds } = trashBundle(catalog, item.id);
  if (folderIds.size === 0) return;
  // One catalog write removes the notes (with tombstones) and their folders
  // together; note files are deleted after it, as for a single note.
  await deleteNotes([...noteIds], c => withFoldersPurged(c, folderIds));
}
