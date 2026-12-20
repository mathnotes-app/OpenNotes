import * as FileSystem from 'expo-file-system/legacy';
import { writeStringAtomic } from './atomicFile';
import { parseTrashedPage, sortTrashedPages, type TrashedPage } from '../utils/pageTrash';

/**
 * Deleted pages live one per file in trashed-pages/, outside note bodies, so
 * a deleted page never weighs on its note's saves and survives the note being
 * edited further. Writes are atomic: a crash leaves the old file or the new one.
 */
const SUBDIR = 'trashed-pages/';
const EXTENSION = '.json';

function directory(): string {
  return `${FileSystem.documentDirectory ?? ''}${SUBDIR}`;
}

function entryPath(id: string): string {
  return `${directory()}${encodeURIComponent(id)}${EXTENSION}`;
}

export async function saveTrashedPage(entry: TrashedPage): Promise<void> {
  const dir = directory();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  if (!await writeStringAtomic(entryPath(entry.id), JSON.stringify(entry))) {
    throw new Error('The deleted page could not be written to Trash');
  }
}

export async function readTrashedPage(id: string): Promise<TrashedPage | null> {
  const path = entryPath(id);
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  const entry = parseTrashedPage(await FileSystem.readAsStringAsync(path));
  if (!entry || entry.id !== id) throw new Error('The deleted page in Trash is damaged');
  return entry;
}

/** Every readable trashed page, newest first. Damaged files are reported and skipped, never deleted. */
export async function listTrashedPages(): Promise<TrashedPage[]> {
  const dir = directory();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) return [];
  const names = (await FileSystem.readDirectoryAsync(dir)).filter(name => name.endsWith(EXTENSION));
  const entries = await Promise.all(names.map(async name => {
    try {
      const entry = parseTrashedPage(await FileSystem.readAsStringAsync(`${dir}${name}`));
      if (!entry) console.warn('[pageTrashStore] skipped an unreadable trashed page', name);
      return entry;
    } catch (error) {
      console.warn('[pageTrashStore] could not read a trashed page', name, error);
      return null;
    }
  }));
  return sortTrashedPages(entries.filter((entry): entry is TrashedPage => entry !== null));
}

export async function deleteTrashedPage(id: string): Promise<void> {
  await FileSystem.deleteAsync(entryPath(id), { idempotent: true });
}

/** Removes every trashed page of notes that are being deleted permanently, reading Trash once. */
export async function deleteTrashedPagesForNotes(noteIds: readonly string[]): Promise<void> {
  const removed = new Set(noteIds);
  const entries = await listTrashedPages();
  await Promise.all(entries.filter(entry => removed.has(entry.noteId)).map(entry => deleteTrashedPage(entry.id)));
}
