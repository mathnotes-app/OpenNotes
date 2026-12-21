import * as FileSystem from 'expo-file-system/legacy';
import { writeStringAtomic } from '../services/atomicFile';
import { parseIndex, serializeIndex, type NoteSearchIndex } from './indexModel';
import { excludeFromBackup } from './searchNative';

/**
 * Search indexes live next to note bodies, one file per note, in
 * Documents/search-index/. They hold only data derived from the note, so they
 * are kept out of the app's iCloud backup (backupEngine copies named folders
 * only), excluded from iOS device backups and Android auto backup, and
 * rebuilt on the device when missing or unreadable.
 */
const INDEX_SUBDIR = 'search-index/';
const INDEX_EXTENSION = '.json';

function indexDir(): string {
  return `${FileSystem.documentDirectory ?? ''}${INDEX_SUBDIR}`;
}

function indexPath(noteId: string): string {
  return `${indexDir()}${encodeURIComponent(noteId)}${INDEX_EXTENSION}`;
}

let dirReady: Promise<void> | null = null;

function ensureDir(): Promise<void> {
  if (!dirReady) {
    dirReady = (async () => {
      const dir = indexDir();
      const info = await FileSystem.getInfoAsync(dir);
      if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      await excludeFromBackup(dir);
    })().catch((error: unknown) => {
      dirReady = null;
      throw error;
    });
  }
  return dirReady;
}

/** The stored index, or null when it is missing, unreadable or outdated. */
export async function loadIndex(noteId: string): Promise<NoteSearchIndex | null> {
  const path = indexPath(noteId);
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists) return null;
  let json: string;
  try {
    json = await FileSystem.readAsStringAsync(path);
  } catch (error) {
    if (__DEV__) console.warn('[search] index unreadable, rebuilding', noteId, error);
    await FileSystem.deleteAsync(path, { idempotent: true });
    return null;
  }
  const index = parseIndex(json, noteId);
  // A damaged or older-format file is discarded; the indexer rebuilds it.
  if (!index) await FileSystem.deleteAsync(path, { idempotent: true });
  return index;
}

export async function saveIndex(index: NoteSearchIndex): Promise<void> {
  await ensureDir();
  const written = await writeStringAtomic(indexPath(index.noteId), serializeIndex(index));
  if (!written) throw new Error(`Search index for ${index.noteId} could not be written`);
}

export async function deleteIndex(noteId: string): Promise<void> {
  await FileSystem.deleteAsync(indexPath(noteId), { idempotent: true });
}

/** Ids of every note with an index file. */
export async function listIndexedNoteIds(): Promise<string[]> {
  const dir = indexDir();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) return [];
  const names = await FileSystem.readDirectoryAsync(dir);
  return names
    .filter(name => name.endsWith(INDEX_EXTENSION))
    .map(name => {
      try {
        return decodeURIComponent(name.slice(0, -INDEX_EXTENSION.length));
      } catch {
        return '';
      }
    })
    .filter(Boolean);
}
