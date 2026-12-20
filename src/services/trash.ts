import * as FileSystem from 'expo-file-system/legacy';
import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import { catalogStore } from './catalogEnv';
import { createNote, deleteNote, deleteNotes, noteIO, readSavedNote, saveNoteBody } from './notesRepo';
import { listTrashEntries, trashBundle, withFoldersPurged, withTrashRestored, type TrashEntry } from './folderTree';
import { deleteTrashedPage, listTrashedPages, readTrashedPage } from './pageTrashStore';
import { withCurrentImagePaths } from '../utils/appDocumentUri';
import { pageId } from '../utils/id';
import { standaloneRestore, withPageRestored, type TrashedPage } from '../utils/pageTrash';

export function trashNote(id: string) {
  return noteIO.enqueue(() => catalogStore.mutate(c => ({
    ...c, notes: c.notes.map(n => n.id === id ? { ...n, trashedAt: new Date().toISOString() } : n),
  })));
}

export async function listTrash(): Promise<TrashEntry[]> {
  const [catalog, pages] = await Promise.all([catalogStore.getCatalog(), listTrashedPages()]);
  const notesById = new Map(catalog.notes.map(note => [note.id, note]));
  const pagesPerNote = new Map<string, number>();
  for (const page of pages) pagesPerNote.set(page.noteId, (pagesPerNote.get(page.noteId) ?? 0) + 1);
  const entries = listTrashEntries(catalog).map(entry => !entry.folder && pagesPerNote.has(entry.id)
    ? { ...entry, trashedPageCount: pagesPerNote.get(entry.id) } : entry);
  const pageEntries: TrashEntry[] = pages.map(page => {
    const note = notesById.get(page.noteId);
    return {
      id: page.id,
      title: note?.title ?? page.noteTitle,
      folder: false,
      page: { pageNumber: page.pageNumber, noteId: page.noteId, note: !note ? 'gone' : note.trashedAt ? 'trash' : 'live' },
    };
  });
  return [...entries, ...pageEntries];
}

/**
 * Restores a deleted page into its note: at its original position when the
 * note's pages are unchanged since, otherwise at the end. A note in Trash is
 * restored with it. When the note no longer exists the page becomes a note of
 * its own, titled like the original.
 */
async function restorePage(id: string): Promise<void> {
  const entry = await readTrashedPage(id);
  if (!entry) throw new Error('The deleted page is no longer in Trash');
  const page = withCurrentImagePaths({ version: '1.0', pages: [entry.page] }, FileSystem.documentDirectory ?? '').pages[0];
  const current: TrashedPage = { ...entry, page };
  const catalog = await catalogStore.getCatalog();
  const note = catalog.notes.find(candidate => candidate.id === entry.noteId);
  if (!note) {
    const standalone = standaloneRestore(current);
    const created = await createNote({ title: entry.noteTitle, ...standalone.paper });
    const saved = await saveNoteBody(created.id, standalone.data);
    if (!saved.ok) {
      await deleteNote(created.id);
      throw new Error('The restored page could not be saved');
    }
  } else {
    const [, body] = await readSavedNote(entry.noteId);
    if (body.kind === 'unreadable') throw new Error('The note cannot be read, so the page was left in Trash');
    const existing: SerializedNotebookData = body.kind === 'ok' ? body.data : { version: '1.0', pages: [] };
    const restored = withPageRestored(existing, current, pageId);
    if (!(await saveNoteBody(entry.noteId, restored.data)).ok) throw new Error('The restored page could not be saved');
    if (note.trashedAt) await catalogStore.mutate(c => withTrashRestored(c, { id: note.id, folder: false }));
  }
  await deleteTrashedPage(id);
}

/**
 * Restores a Trash entry (with everything trashed together with it), or
 * permanently deletes it. Restored items return to their original folder, or
 * to the library root when that folder is gone or still in Trash.
 */
export async function changeTrash(item: Pick<TrashEntry, 'id' | 'folder' | 'page'>, purge: boolean): Promise<void> {
  if (item.page) {
    if (purge) await deleteTrashedPage(item.id);
    else await restorePage(item.id);
    return;
  }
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
