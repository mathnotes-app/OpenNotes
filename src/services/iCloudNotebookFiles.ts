import * as FS from 'expo-file-system/legacy';
import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import type { NoteMetadata } from '../types/note';
import { rebaseAppDocumentUri } from '../utils/appDocumentUri';
import { noteId } from '../utils/id';
import { ensureDirectoryForSyncedPdf, pdfUriForNote } from './pdfStorage';
import { createEmptyNotebookData, readBody, writeBody } from './noteBodyStorage';
import {
  mapNotebookAssets, parseDriveManifest, STAGING_DIRECTORY, trashedPagePackageName, validateAssetName, voiceClipName,
  voicePackageName, type DriveManifest,
} from './iCloudNotebookFormat';
import { voiceDirectory } from '../notebookTools/voiceStorage';
import { listTrashedPagesForNote, saveTrashedPage } from './pageTrashStore';
import { parseTrashedPage, type TrashedPage } from '../utils/pageTrash';

/** A deleted page is parsed in memory, like body.json; larger files are rejected unread. */
const MAX_TRASHED_PAGE_BYTES = 256 * 1024 * 1024;

export interface StageOptions {
  /** Library exports include voice recordings; iCloud Drive sync leaves them out. */
  includeVoice?: boolean;
  /**
   * Library exports include the note's deleted pages in Trash, except ids
   * already deleted permanently (a crash can leave such a file behind).
   */
  trashedPages?: { skip: ReadonlySet<string> };
}

export function newStage(): { id: string; uri: string; clean: () => Promise<void> } {
  if (!FS.cacheDirectory) throw new Error('Notebook staging is unavailable');
  const id = noteId();
  const uri = `${FS.cacheDirectory}${STAGING_DIRECTORY}${id}/`;
  return { id, uri, clean: () => FS.deleteAsync(uri, { idempotent: true }) };
}

function localImage(uri: string): string {
  const directory = FS.documentDirectory;
  if (!directory) throw new Error('Local storage is unavailable');
  const rebased = rebaseAppDocumentUri(uri, directory);
  // Only files managed by OpenNotes can enter an iCloud notebook. An
  // externally edited package cannot trick this path into copying other files.
  const prefix = `${directory}images/`;
  if (!rebased.startsWith(prefix) || !/^[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(rebased.slice(prefix.length))) {
    throw new Error('An image is outside notebook storage');
  }
  const leaf = rebased.slice(rebased.lastIndexOf('/') + 1);
  if (leaf === '.' || leaf === '..') throw new Error('An image path is invalid');
  return rebased;
}

/** Recorded clips of a note, oldest first. */
async function voiceClips(noteId: string): Promise<string[]> {
  const directory = voiceDirectory(noteId);
  const info = await FS.getInfoAsync(directory);
  if (!info.exists) return [];
  return (await FS.readDirectoryAsync(directory)).filter(name => /^[0-9]{1,16}\.m4a$/.test(name)).sort();
}

/** A deleted page is secondary to the notebook: one whose image is gone is left out rather than failing the package. */
async function hasReadableImages(entry: TrashedPage): Promise<boolean> {
  const uris = (entry.page.insertedElements ?? []).flatMap(element =>
    [element.sourceUri, element.renderedImageUri].filter((uri): uri is string => typeof uri === 'string' && !!uri));
  for (const uri of uris) {
    let file: string;
    try { file = localImage(uri); } catch { return false; }
    const info = await FS.getInfoAsync(file);
    if (!info.exists || info.isDirectory) return false;
  }
  return true;
}

/** A deleted page with its image references mapped by `map`. */
function mapTrashedPage(entry: TrashedPage, map: (uri: string) => string): TrashedPage {
  const [page] = mapNotebookAssets({ version: '1.0', pages: [entry.page] }, map).pages;
  return { ...entry, page };
}

/**
 * Writes a .opennotes package for one note into `stage`. iCloud Drive sync
 * leaves voice recordings and deleted pages out so packages stay readable by
 * earlier releases on a user's other devices; library exports include them.
 */
export async function stageLocalNotebook(
  stage: string, note: NoteMetadata, originId = note.id, options: StageOptions = {},
): Promise<DriveManifest> {
  await FS.makeDirectoryAsync(stage, { intermediates: true });
  const body = await readBody(note.id);
  if (body.kind === 'unreadable') throw new Error('This notebook could not be read');
  const sources = new Map<string, string>();
  const map = (uri: string) => {
    const file = localImage(uri);
    const existing = sources.get(file);
    if (existing) return existing;
    const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
    const name = validateAssetName(`asset-${sources.size}.${ext}`);
    sources.set(file, name);
    return name;
  };
  const portable = body.kind === 'ok' ? mapNotebookAssets(body.data, map) : null;
  const cover = note.customCoverUri ? map(note.customCoverUri) : undefined;
  const trashed: TrashedPage[] = [];
  if (options.trashedPages) {
    for (const entry of await listTrashedPagesForNote(note.id)) {
      if (options.trashedPages.skip.has(entry.id)) continue;
      if (!(await hasReadableImages(entry))) {
        console.warn('[iCloudNotebookFiles] a deleted page with a missing image was left out', entry.id);
        continue;
      }
      trashed.push(mapTrashedPage({ ...entry, noteId: originId }, map));
    }
  }
  for (const [from, name] of sources) await FS.copyAsync({ from, to: stage + name });
  if (note.pdfUri) await FS.copyAsync({ from: pdfUriForNote(note.id), to: stage + 'source.pdf' });
  if (portable) await FS.writeAsStringAsync(stage + 'body.json', JSON.stringify(portable));
  const voice: string[] = [];
  if (options.includeVoice) {
    for (const clip of await voiceClips(note.id)) {
      const name = voicePackageName(clip);
      await FS.copyAsync({ from: voiceDirectory(note.id) + clip, to: stage + name });
      voice.push(name);
    }
  }
  const trashedPages = trashed.map((_, index) => trashedPagePackageName(index));
  for (const [index, entry] of trashed.entries()) {
    await FS.writeAsStringAsync(stage + trashedPages[index], JSON.stringify(entry));
  }
  // Library folders are deliberately not part of a Drive notebook. Each
  // .opennotes package is an individually shared, flat document in the app's
  // iCloud Drive folder (which Files lets people reorganize freely), and folder
  // ids are local to one device's catalog. On import, a notebook that replaces
  // a linked copy keeps its local folder; a new one arrives at the root.
  // Deleted pages in Trash are likewise left out: a Drive notebook mirrors the
  // live notebook people open and share, not this device's Trash. Trash,
  // including deleted pages, is covered by the iCloud backup (backupEngine.ts).
  const manifest: DriveManifest = {
    version: 1,
    revision: noteId(),
    note: { ...note, id: originId, folderId: null, pdfUri: null, thumbnailUri: null, thumbnailVersion: undefined, customCoverUri: null },
    hasPdf: !!note.pdfUri,
    hasBody: !!portable,
    cover,
    ...(voice.length ? { voice } : {}),
    ...(trashedPages.length ? { trashedPages } : {}),
  };
  await FS.writeAsStringAsync(stage + 'manifest.json', JSON.stringify(manifest));
  return manifest;
}

export async function readDriveManifest(stage: string): Promise<DriveManifest> {
  return parseDriveManifest(await FS.readAsStringAsync(stage + 'manifest.json'));
}

/** PDF originals are immutable for a given notebook. A changed original is
 * imported as a separate notebook so cached ink never lands over another PDF. */
export async function canReplaceNotebookPdf(stage: string, manifest: DriveManifest, note: NoteMetadata): Promise<boolean> {
  if (!note.pdfUri) return true;
  if (!manifest.hasPdf) return false;
  const [current, incoming] = await Promise.all([
    FS.getInfoAsync(pdfUriForNote(note.id), { md5: true }),
    FS.getInfoAsync(stage + 'source.pdf', { md5: true }),
  ]);
  return !current.exists || (incoming.exists && !incoming.isDirectory && !current.isDirectory && current.md5 === incoming.md5);
}

async function installFile(from: string, to: string): Promise<void> {
  const source = await FS.getInfoAsync(from);
  if (!source.exists || source.isDirectory) throw new Error('A notebook attachment is missing');
  const existing = await FS.getInfoAsync(to);
  if (existing.exists) {
    if (!existing.isDirectory && source.size === existing.size) return;
    throw new Error('A different attachment already exists');
  }
  const temporary = to + '.icloud-tmp';
  await FS.deleteAsync(temporary, { idempotent: true });
  try {
    await FS.copyAsync({ from, to: temporary });
    const copy = await FS.getInfoAsync(temporary);
    if (!copy.exists || copy.isDirectory || copy.size !== source.size) throw new Error('Incomplete notebook attachment');
    await FS.moveAsync({ from: temporary, to });
  } finally {
    await FS.deleteAsync(temporary, { idempotent: true });
  }
}

/**
 * Installs a staged package as note `id`. Deleted pages are installed only
 * when asked (library import): iCloud Drive sync can install into the same
 * note again on every update, which would add the same pages to Trash each time.
 */
export async function installStagedNotebook(
  stage: string, manifest: DriveManifest, id: string, options: { trashedPages?: boolean } = {},
): Promise<NoteMetadata> {
  const docs = FS.documentDirectory;
  if (!docs) throw new Error('Local storage is unavailable');
  const assets = new Map<string, string>();
  const record = (name: string) => {
    validateAssetName(name);
    assets.set(name, name);
    return name;
  };
  const portable = manifest.hasBody
    ? mapNotebookAssets(JSON.parse(await FS.readAsStringAsync(stage + 'body.json')) as SerializedNotebookData, record)
    : createEmptyNotebookData();
  if (manifest.cover) record(manifest.cover);
  const trashed: TrashedPage[] = [];
  for (const name of options.trashedPages ? manifest.trashedPages ?? [] : []) trashed.push(mapTrashedPage(await readStagedTrashedPage(stage, name), record));
  if (assets.size) {
    const directory = `${docs}images/${encodeURIComponent(id)}/`;
    await FS.makeDirectoryAsync(directory, { intermediates: true });
    for (const name of assets.keys()) {
      const from = stage + name;
      const info = await FS.getInfoAsync(from, { md5: true });
      if (!info.exists || info.isDirectory || !info.md5 || !/^[a-f0-9]{32}$/i.test(info.md5)) {
        throw new Error('A notebook image is missing');
      }
      const to = directory + 'icloud-' + info.md5 + name.slice(name.lastIndexOf('.'));
      await installFile(from, to);
      assets.set(name, to);
    }
  }
  const body = mapNotebookAssets(portable, name => assets.get(name)!);
  const customCoverUri = manifest.cover ? assets.get(manifest.cover)! : null;
  const pdfUri = manifest.hasPdf ? pdfUriForNote(id) : null;
  if (pdfUri) {
    await ensureDirectoryForSyncedPdf();
    await installFile(stage + 'source.pdf', pdfUri);
  }
  if (manifest.voice?.length) {
    const directory = voiceDirectory(id);
    await FS.makeDirectoryAsync(directory, { intermediates: true });
    for (const name of manifest.voice) await installFile(stage + name, directory + voiceClipName(name));
  }
  if (!(await writeBody(id, body))) throw new Error('Could not save the downloaded notebook');
  // Each deleted page gets a fresh entry id, so it can never replace an entry
  // already in Trash or match one deleted permanently on this device.
  for (const entry of trashed) {
    await saveTrashedPage({ ...mapTrashedPage(entry, name => assets.get(name)!), id: noteId(), noteId: id, noteTitle: manifest.note.title });
  }
  return { ...manifest.note, id, pdfUri, customCoverUri };
}

async function readStagedTrashedPage(stage: string, name: string): Promise<TrashedPage> {
  const info = await FS.getInfoAsync(stage + name);
  if (!info.exists || info.isDirectory) throw new Error('A deleted page is missing');
  if (info.size > MAX_TRASHED_PAGE_BYTES) throw new Error('A deleted page is too large');
  const entry = parseTrashedPage(await FS.readAsStringAsync(stage + name));
  if (!entry) throw new Error('A deleted page is damaged');
  return entry;
}
