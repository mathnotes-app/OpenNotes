import * as FileSystem from 'expo-file-system/legacy';
import { writeStringAtomic } from './atomicFile';
import { parseTrashedPage, sortTrashedPages, type TrashedPage } from '../utils/pageTrash';

/**
 * Deleted pages live one per file in trashed-pages/<note id>/<page id>.json,
 * outside note bodies, so a deleted page never weighs on its note's saves and
 * survives the note being edited further. Grouping by note lets the iCloud
 * backup tie each file to its note (as it does for images/<note id>/) and
 * lets deleting a note drop its trashed pages in one directory delete.
 * Writes are atomic: a crash leaves the old file or the new one.
 */
export const TRASHED_PAGES_DIR = 'trashed-pages';
const EXTENSION = '.json';

/** Identifies one trashed page on disk. */
export interface TrashedPageRef {
  noteId: string;
  id: string;
}

function root(): string {
  return `${FileSystem.documentDirectory ?? ''}${TRASHED_PAGES_DIR}/`;
}

function noteDirectory(noteId: string): string {
  return `${root()}${encodeURIComponent(noteId)}/`;
}

function entryPath(ref: TrashedPageRef): string {
  return `${noteDirectory(ref.noteId)}${encodeURIComponent(ref.id)}${EXTENSION}`;
}

export async function saveTrashedPage(entry: TrashedPage): Promise<void> {
  // makeDirectoryAsync with intermediates does nothing when the directory exists.
  await FileSystem.makeDirectoryAsync(noteDirectory(entry.noteId), { intermediates: true });
  if (!await writeStringAtomic(entryPath(entry), JSON.stringify(entry))) {
    throw new Error('The deleted page could not be written to Trash');
  }
}

export async function readTrashedPage(ref: TrashedPageRef): Promise<TrashedPage | null> {
  const path = entryPath(ref);
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  const entry = parseTrashedPage(await FileSystem.readAsStringAsync(path));
  if (!entry || entry.id !== ref.id || entry.noteId !== ref.noteId) {
    throw new Error('The deleted page in Trash is damaged');
  }
  return entry;
}

async function readEntry(path: string): Promise<TrashedPage | null> {
  try {
    const entry = parseTrashedPage(await FileSystem.readAsStringAsync(path));
    if (!entry) console.warn('[pageTrashStore] skipped an unreadable trashed page', path);
    return entry;
  } catch (error) {
    console.warn('[pageTrashStore] could not read a trashed page', path, error);
    return null;
  }
}

async function listDirectory(path: string): Promise<string[]> {
  const info = await FileSystem.getInfoAsync(path);
  return info.exists && info.isDirectory ? FileSystem.readDirectoryAsync(path) : [];
}

/** Every readable trashed page, newest first. Damaged files are reported and skipped, never deleted. */
export async function listTrashedPages(): Promise<TrashedPage[]> {
  const noteDirs = await listDirectory(root());
  const paths = (await Promise.all(noteDirs.map(async dir => {
    const names = await listDirectory(`${root()}${dir}/`);
    return names.filter(name => name.endsWith(EXTENSION)).map(name => `${root()}${dir}/${name}`);
  }))).flat();
  const entries = await Promise.all(paths.map(readEntry));
  return sortTrashedPages(entries.filter((entry): entry is TrashedPage => entry !== null));
}

/** The readable trashed pages of one note, newest first. Damaged files are reported and skipped. */
export async function listTrashedPagesForNote(noteId: string): Promise<TrashedPage[]> {
  const directory = noteDirectory(noteId);
  const names = (await listDirectory(directory)).filter(name => name.endsWith(EXTENSION));
  const entries = await Promise.all(names.map(name => readEntry(directory + name)));
  return sortTrashedPages(entries.filter((entry): entry is TrashedPage => entry !== null && entry.noteId === noteId));
}

export async function deleteTrashedPage(ref: TrashedPageRef): Promise<void> {
  await FileSystem.deleteAsync(entryPath(ref), { idempotent: true });
}

/** Removes every trashed page of notes that are being deleted permanently. */
export async function deleteTrashedPagesForNotes(noteIds: readonly string[]): Promise<void> {
  await Promise.all(noteIds.map(noteId => FileSystem.deleteAsync(noteDirectory(noteId), { idempotent: true })));
}
