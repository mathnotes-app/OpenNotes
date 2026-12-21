// Real environment for the PDF mirror: the catalog, saved note bodies, the
// PDF renderer, and the native folder destination.
import * as FS from 'expo-file-system/legacy';
import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import type { NoteMetadata } from '../../types/note';
import { catalogStore } from '../catalogEnv';
import { ExportProgress, type ExportStep } from '../exportProgress';
import { isForegroundExportActive, renderNotebookPdf } from '../exportService';
import { writeStringAtomic } from '../atomicFile';
import { bodyFileUri, createEmptyNotebookData } from '../noteBodyStorage';
import { readSavedNote } from '../notesRepo';
import { createPdfNotebookData } from '../pdfStorage';
import { PDFUtilsModule } from '../pdfUtilsModule';
import { paperBackgroundType } from '../../utils/paperSpacing';
import { DestinationError, type DestinationErrorCode, type MirrorDestination, type MirrorEnv } from './mirrorEngine';
import { isLegacyDriveRecord } from './mirrorSettings';
import { nativeCode, requirePortableFiles, type NativeWrite } from './portableFilesModule';

const RECORD_DIRECTORY = 'pdf-mirror/';

function recordUri(key: string): string {
  if (!FS.documentDirectory) throw new Error('Local storage is unavailable');
  if (!/^[A-Za-z0-9_.() -]{1,200}$/.test(key)) throw new Error('Invalid mirror key');
  return `${FS.documentDirectory}${RECORD_DIRECTORY}${encodeURIComponent(key)}.json`;
}

/** Turns a native rejection into the engine's destination error. */
export function destinationFailure(error: unknown): DestinationError {
  const codes: Record<string, DestinationErrorCode> = {
    E_PERMISSION: 'permission', E_MISSING: 'missing', E_NONE: 'missing', E_FULL: 'full', E_UNAVAILABLE: 'unavailable',
  };
  const code = nativeCode(error);
  return new DestinationError(code && codes[code] ? codes[code] : 'io', error instanceof Error ? error.message : String(error));
}

async function call<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw destinationFailure(error);
  }
}

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

class MirrorProgress extends ExportProgress {
  constructor(pages: number, private readonly stop: () => boolean) { super(pages); }
  update(step: ExportStep) {
    if (this.stop()) this.cancelled = true;
    super.update(step);
  }
}

async function savedNotebook(note: NoteMetadata): Promise<SerializedNotebookData> {
  const [, body] = await readSavedNote(note.id);
  if (body.kind === 'ok') return body.data;
  if (body.kind === 'unreadable') throw new Error('The saved notebook could not be read');
  if (!note.pdfUri) return createEmptyNotebookData();
  const count = await PDFUtilsModule?.getPageCount?.(note.pdfUri);
  if (!count) throw new Error('The notebook PDF could not be read');
  return createPdfNotebookData(count);
}

/** Renders the last saved state of a note to a temporary PDF the caller deletes. */
export async function renderSavedNotePdf(note: NoteMetadata, isCancelled: () => boolean): Promise<string> {
  const data = await savedNotebook(note);
  if (isCancelled()) throw new Error('Export cancelled');
  return renderNotebookPdf({
    data,
    pdfBackgroundUri: note.pdfUri,
    backgroundType: paperBackgroundType(note.backgroundType, note.lineSpacing),
    // Letter or A4 sheets as in the editor; imported PDF pages keep their own size.
    pageSize: note.pageSize,
    progress: new MirrorProgress(data.pages.length, isCancelled),
  });
}

export const mirrorEnv: MirrorEnv = {
  async readLibrary() {
    const catalog = await catalogStore.getCatalog();
    return { notes: catalog.notes, folders: catalog.folders };
  },

  async bodyStamp(noteId) {
    const info = await FS.getInfoAsync(bodyFileUri(noteId));
    return info.exists ? `${info.modificationTime}:${info.size}` : 'none';
  },

  async exportPdf(note, isCancelled) {
    // A PDF the user is waiting on comes first; mirroring resumes after it.
    while (isForegroundExportActive()) {
      if (isCancelled()) throw new Error('Export cancelled');
      await delay(1000);
    }
    return renderSavedNotePdf(note, isCancelled);
  },

  async discard(uri) {
    await FS.deleteAsync(uri, { idempotent: true });
  },

  async loadRecord(key) {
    const uri = recordUri(key);
    const info = await FS.getInfoAsync(uri);
    return info.exists ? FS.readAsStringAsync(uri) : null;
  },

  async saveRecord(key, raw) {
    if (!FS.documentDirectory) throw new Error('Local storage is unavailable');
    await FS.makeDirectoryAsync(FS.documentDirectory + RECORD_DIRECTORY, { intermediates: true });
    if (!(await writeStringAtomic(recordUri(key), raw))) throw new Error('The PDF list could not be saved');
  },

  now: () => new Date().toISOString(),
};

function written(result: NativeWrite) {
  return { identity: { size: result.size, modified: result.modified }, createdDirectories: result.createdDirectories ?? [] };
}

/** The folder the user picked, through the native module. */
export function nativeDestination(key: string): MirrorDestination {
  const native = requirePortableFiles();
  const kind = 'folder';
  const folder = '';
  return {
    key,
    stat: path => call(async () => {
      const result = await native.stat(kind, folder, path);
      // A folder where a PDF should be is someone else's; report it as occupied.
      return result ? { size: result.directory ? -1 : result.size, modified: result.modified } : null;
    }),
    write: (path, source) => call(async () => written(await native.writeFile(kind, folder, path, source))),
    move: (from, to, expected) => call(async () =>
      written(await native.moveFile(kind, folder, from, to, expected.size, expected.modified ?? -1))),
    remove: (path, expected) => call(() => native.removeFile(kind, folder, path, expected.size, expected.modified ?? -1)),
    removeEmptyDirectory: path => call(() => native.removeEmptyDirectory(kind, folder, path)),
  };
}

/**
 * Deletes this device's bookkeeping for the removed iCloud Drive PDF copy.
 * Only local status records in the app's own storage; never a file in iCloud Drive.
 */
export async function discardLegacyDriveRecords(): Promise<void> {
  if (!FS.documentDirectory) return;
  const directory = FS.documentDirectory + RECORD_DIRECTORY;
  const info = await FS.getInfoAsync(directory);
  if (!info.exists || !info.isDirectory) return;
  for (const name of await FS.readDirectoryAsync(directory)) {
    if (isLegacyDriveRecord(name)) await FS.deleteAsync(directory + name, { idempotent: true });
  }
}
