// "Export library": one .zip with every live notebook as a PDF and as a
// lossless .opennotes package, mirroring the library's folders. The layout
// is specified in docs/opennotes-format.md.
import * as FS from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { appVersionLabel } from '../appVersion';
import { catalogStore } from '../catalogEnv';
import { holdBackgroundPdfWork } from '../exportService';
import { newStage, stageLocalNotebook } from '../iCloudNotebookFiles';
import { noteIO } from '../notesRepo';
import {
  exportLayout, LIBRARY_MANIFEST, libraryArchiveName, LIBRARY_README, libraryManifest, libraryReadme, type ExportLayoutItem,
} from './libraryArchive';
import type { LibraryJob } from './libraryJob';
import { cleanStaleTransfers } from './transferCleanup';
import { renderSavedNotePdf } from './mirrorEnv';
import { requirePortableFiles, type PortableFilesNative } from './portableFilesModule';

export interface LibraryExportResult {
  /** Notebooks written to the archive. */
  notebooks: number;
  /** Notebooks left out because their saved copy could not be read. */
  skipped: string[];
  /** Notebooks in the archive without a PDF because rendering failed. */
  withoutPdf: string[];
  /** False when this device has no share sheet; the archive was not handed over. */
  shared: boolean;
}

export class LibraryEmptyError extends Error {
  constructor() {
    super('There are no notebooks to export');
    this.name = 'LibraryEmptyError';
  }
}

async function addPackage(
  native: PortableFilesNative, zip: string, item: ExportLayoutItem, deletedPageIds: ReadonlySet<string>,
): Promise<void> {
  const stage = newStage();
  try {
    // Lossless: voice recordings and the note's deleted pages in Trash travel too.
    await noteIO.enqueue(() => stageLocalNotebook(stage.uri, item.note, item.note.id,
      { includeVoice: true, trashedPages: { skip: deletedPageIds } }));
    const files = (await FS.readDirectoryAsync(stage.uri)).sort();
    for (const file of files) {
      // JSON compresses well; images, PDFs and audio are already compressed.
      await native.zipAddFile(zip, `${item.package}/${file}`, stage.uri + file, file.endsWith('.json'));
    }
  } finally {
    await stage.clean();
  }
}

async function addPdf(native: PortableFilesNative, zip: string, item: ExportLayoutItem, job: LibraryJob): Promise<void> {
  const rendered = await renderSavedNotePdf(item.note, () => job.cancelled);
  try {
    await native.zipAddFile(zip, item.pdf, rendered, false);
  } finally {
    await FS.deleteAsync(rendered, { idempotent: true });
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Builds the archive and opens the share sheet. A notebook whose saved copy
 * cannot be read is left out and named in the result; one whose PDF cannot be
 * rendered keeps its lossless package. Throws LibraryCancelled on cancel.
 */
export async function exportLibrary(job: LibraryJob): Promise<LibraryExportResult> {
  const native = requirePortableFiles();
  if (!FS.cacheDirectory) throw new Error('Temporary storage is unavailable');
  await cleanStaleTransfers();
  const release = holdBackgroundPdfWork();
  const directory = `${FS.cacheDirectory}library-export-${Date.now()}/`;
  let zip: string | null = null;
  try {
    job.report({ phase: 'preparing' });
    const catalog = await catalogStore.getCatalog();
    const layout = exportLayout(catalog.notes, catalog.folders);
    const deletedPageIds = new Set(Object.keys(catalog.deletedTrashedPageIds ?? {}));
    if (!layout.length) throw new LibraryEmptyError();
    await FS.makeDirectoryAsync(directory, { intermediates: true });
    const name = libraryArchiveName(new Date());
    const uri = directory + name;
    const id = await native.zipCreate(uri);
    zip = id;
    const stopNative = job.onCancel(() => {
      native.zipCancel(id).catch(error => console.warn('[libraryExport] cancel failed', error));
    });
    const written: Array<{ item: ExportLayoutItem; hasPdf: boolean }> = [];
    const skipped: string[] = [];
    const withoutPdf: string[] = [];
    try {
      for (const [index, item] of layout.entries()) {
        job.report({ phase: 'notebooks', done: index, total: layout.length, current: item.note.title });
        try {
          await addPackage(native, id, item, deletedPageIds);
        } catch (error) {
          job.check();
          console.warn('[libraryExport] notebook left out', item.note.id, messageOf(error));
          skipped.push(item.note.title);
          continue;
        }
        let hasPdf = true;
        try {
          await addPdf(native, id, item, job);
        } catch (error) {
          job.check();
          console.warn('[libraryExport] PDF not rendered', item.note.id, messageOf(error));
          withoutPdf.push(item.note.title);
          hasPdf = false;
        }
        written.push({ item, hasPdf });
      }
      job.report({ phase: 'finishing', done: layout.length, current: '' });
      if (!written.length) throw new Error('No notebook could be read');
      const exportedAt = new Date().toISOString();
      const app = `OpenNotes ${appVersionLabel()}`;
      await native.zipAddText(id, LIBRARY_MANIFEST, JSON.stringify(libraryManifest(written, catalog.folders, exportedAt, app), null, 2));
      await native.zipAddText(id, LIBRARY_README, libraryReadme(exportedAt, app));
      await native.zipFinish(id);
      zip = null;
    } finally {
      stopNative();
    }
    job.report({ phase: 'sharing' });
    const shared = await Sharing.isAvailableAsync();
    if (shared) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/zip',
        UTI: 'public.zip-archive',
        dialogTitle: name,
      });
    }
    return { notebooks: written.length, skipped, withoutPdf, shared };
  } finally {
    if (zip) await native.zipCancel(zip).catch(error => console.warn('[libraryExport] cleanup failed', error));
    await FS.deleteAsync(directory, { idempotent: true });
    release();
  }
}
