// Imports several files picked in the library's "+" menu at once: PDFs,
// photos and text files, .zip archives of PDFs (a GoodNotes or Notability
// library exported as PDFs, folders included), and OpenNotes exports, which
// go through the lossless restore. Every note lands in the folder the person
// is looking at. One file that fails never stops the others.
import * as FS from 'expo-file-system/legacy';
import { t } from '../../i18n';
import type { NoteMetadata } from '../../types/note';
import { noteId } from '../../utils/id';
import { scheduleLibraryBackfill } from '../../search/indexScheduler';
import { catalogStore } from '../catalogEnv';
import { liveFolderExists } from '../folderTree';
import { holdBackgroundPdfWork } from '../exportService';
import { recordSuccessfulNoteSave } from '../lifecycleService';
import { writeBody } from '../noteBodyStorage';
import { deleteNoteFiles, noteIO } from '../notesRepo';
import { asPdf } from '../../notebookTools/importDocument';
import { createPdfNotebookData, storePdf, type PickedDocument } from '../pdfStorage';
import { ArchiveError, extractionBatches, foldersFromPaths } from './libraryArchive';
import { createImportFolders, importLibrary } from './libraryImport';
import type { LibraryJob } from './libraryJob';
import { isOpenNotesArchive, isZipDocument, PDF_ARCHIVE_LIMITS, planPdfArchive, type PlannedPdf } from './pdfArchive';
import { requirePortableFiles } from './portableFilesModule';
import { cleanStaleTransfers } from './transferCleanup';

export interface DocumentImportResult {
  imported: number;
  /** Notes from an OpenNotes export that were already in the library. */
  unchanged: number;
  /** Names of files (or PDFs inside a .zip) that could not be imported. */
  failed: string[];
  /** Files inside a .zip that are not PDFs. */
  skipped: number;
  /** Archives that could not be read at all, with the reason. */
  unreadable: UnreadableArchive[];
}

export interface UnreadableArchive {
  name: string;
  /** What the archive was taken for: an OpenNotes export or a .zip of PDFs. */
  kind: 'export' | 'pdfs';
  error: unknown;
}

/**
 * Notes added per catalog write. Each write rewrites the whole catalog and
 * refreshes the library, so a large archive commits in sizeable steps.
 */
const INSTALL_BATCH = 50;

interface PendingNote { file: string; title: string; folderId: string | null; label: string }

type ZipPlan =
  | { kind: 'export'; document: PickedDocument }
  | { kind: 'pdfs'; document: PickedDocument; pdfs: PlannedPdf[]; skipped: number };

/** The open folder if it is still live, otherwise the library root. */
async function liveFolder(folderId: string | null): Promise<string | null> {
  return liveFolderExists(await catalogStore.getCatalog(), folderId) ? folderId : null;
}

/** Stores one PDF as a new note's files. Nothing is listed in the library yet. */
async function prepareNote(item: PendingNote): Promise<NoteMetadata> {
  const id = noteId();
  try {
    const title = item.title || t.common.untitled;
    const stored = await storePdf(id, item.file, `${title}.pdf`);
    if (!(await writeBody(id, createPdfNotebookData(stored.pageCount)))) throw new Error('The note could not be saved');
    const now = new Date().toISOString();
    return {
      id, title, folderId: item.folderId, createdAt: now, updatedAt: now, backgroundType: 'pdf',
      lineSpacing: 'standard', pageSize: stored.pageSize, pdfUri: stored.uri, thumbnailUri: null,
    };
  } catch (error) {
    await deleteNoteFiles(id).catch(cleanup => console.warn('[documentImport] cleanup failed', cleanup));
    throw error;
  }
}

async function discard(notes: NoteMetadata[]): Promise<void> {
  for (const note of notes) {
    await deleteNoteFiles(note.id).catch(cleanup => console.warn('[documentImport] cleanup failed', cleanup));
  }
}

/** Lists prepared notes in one catalog write. A folder trashed meanwhile sends its notes to the root. */
async function commitNotes(notes: NoteMetadata[]): Promise<void> {
  await noteIO.enqueue(() => catalogStore.mutate(catalog => {
    const live = new Set(catalog.folders.filter(folder => !folder.trashedAt).map(folder => folder.id));
    const placed = notes.map(note => (note.folderId && !live.has(note.folderId) ? { ...note, folderId: null } : note));
    return { ...catalog, notes: [...placed, ...catalog.notes] };
  }));
}

interface ArchiveFolders {
  folderFor: (path: string[]) => string | null;
  /** Folders this import added; existing folders with the same name are reused. */
  created: string[];
}

async function createArchiveFolders(paths: string[][], parentId: string | null): Promise<ArchiveFolders> {
  const records = foldersFromPaths(paths, new Date().toISOString());
  const { idMap, created } = await createImportFolders(records.folders, parentId);
  return {
    created,
    folderFor: path => {
      const key = records.idFor(path);
      return key ? idMap.get(key) ?? parentId : parentId;
    },
  };
}

/** After a failed archive: drops the folders it added that ended up holding nothing. */
async function removeEmptyFolders(created: string[]): Promise<void> {
  if (!created.length) return;
  await noteIO.enqueue(() => catalogStore.mutate(catalog => {
    const candidates = new Set(created);
    let folders = catalog.folders;
    for (;;) {
      const occupied = new Set([
        ...catalog.notes.map(note => note.folderId),
        ...folders.map(folder => folder.parentId),
      ]);
      const kept = folders.filter(folder => !candidates.has(folder.id) || occupied.has(folder.id));
      if (kept.length === folders.length) break;
      folders = kept;
    }
    return folders.length === catalog.folders.length ? null : { ...catalog, folders };
  }));
}

async function planZip(document: PickedDocument): Promise<ZipPlan> {
  const native = requirePortableFiles();
  const entries = await native.zipList(document.uri, PDF_ARCHIVE_LIMITS.maxEntries + 1);
  if (isOpenNotesArchive(entries)) return { kind: 'export', document };
  const info = await FS.getInfoAsync(document.uri);
  if (!info.exists || info.isDirectory) throw new ArchiveError('malformed', 'The archive could not be read');
  const plan = planPdfArchive(entries, info.size);
  return { kind: 'pdfs', document, pdfs: plan.pdfs, skipped: plan.skipped };
}

/**
 * Imports `documents` into `folderId` (null: the library root). Throws only
 * LibraryCancelled; everything else is reported in the result. Each picked
 * file is a private copy and is deleted afterwards.
 */
export async function importDocuments(documents: PickedDocument[], folderId: string | null, job: LibraryJob): Promise<DocumentImportResult> {
  if (!FS.cacheDirectory) throw new Error('Temporary storage is unavailable');
  await cleanStaleTransfers();
  const release = holdBackgroundPdfWork();
  const root = `${FS.cacheDirectory}pdf-import-${Date.now()}/`;
  const result: DocumentImportResult = { imported: 0, unchanged: 0, failed: [], skipped: 0, unreadable: [] };
  let firstImported: string | null = null;
  let done = 0;
  let total = 0;

  /** Prepares and lists a batch; a file that fails is reported by name. */
  async function install(items: PendingNote[]): Promise<void> {
    const prepared: NoteMetadata[] = [];
    try {
      for (const item of items) {
        job.report({ phase: 'notebooks', done, total, current: item.label });
        try {
          prepared.push(await prepareNote(item));
        } catch (error) {
          console.warn('[documentImport] not imported', item.label, error instanceof Error ? error.message : error);
          result.failed.push(item.label);
        }
        done++;
      }
    } catch (error) {
      // Cancelled mid-batch: files of notes the library never listed must not linger.
      await discard(prepared);
      throw error;
    }
    if (!prepared.length) return;
    try {
      await commitNotes(prepared);
      result.imported += prepared.length;
      firstImported ??= prepared[0].id;
    } catch (error) {
      console.warn('[documentImport] could not add notes to the library', error);
      result.failed.push(...prepared.map(note => note.title));
      await discard(prepared);
    }
  }

  try {
    job.report({ phase: 'preparing' });
    await FS.makeDirectoryAsync(root, { intermediates: true });
    const target = await liveFolder(folderId);
    const loose = documents.filter(document => !isZipDocument(document.name, document.mimeType));
    const plans: ZipPlan[] = [];
    for (const document of documents.filter(item => isZipDocument(item.name, item.mimeType))) {
      job.check();
      try {
        plans.push(await planZip(document));
      } catch (error) {
        result.unreadable.push({ name: document.name, kind: 'pdfs', error });
      }
    }
    total = loose.length + plans.reduce((sum, plan) => sum + (plan.kind === 'pdfs' ? plan.pdfs.length : 0), 0);

    for (let start = 0; start < loose.length; start += INSTALL_BATCH) {
      const items: PendingNote[] = [];
      for (const document of loose.slice(start, start + INSTALL_BATCH)) {
        job.check();
        try {
          // Photos and text become a PDF first; a PDF is used as picked.
          const file = await asPdf(document);
          items.push({ file, title: document.name.replace(/\.[^.]+$/, '').trim(), folderId: target, label: document.name });
        } catch (error) {
          console.warn('[documentImport] not imported', document.name, error instanceof Error ? error.message : error);
          result.failed.push(document.name);
          done++;
        }
      }
      try {
        await install(items);
      } finally {
        for (const item of items) {
          if (!documents.some(document => document.uri === item.file)) await FS.deleteAsync(item.file, { idempotent: true });
        }
      }
    }

    for (const plan of plans) {
      job.check();
      if (plan.kind === 'export') {
        try {
          const restored = await importLibrary({ uri: plan.document.uri, directory: plan.document.uri, name: plan.document.name, kind: 'zip' }, job);
          result.imported += restored.imported;
          result.unchanged += restored.unchanged;
          result.failed.push(...restored.failed);
        } catch (error) {
          job.check();
          result.unreadable.push({ name: plan.document.name, kind: 'export', error });
        }
        continue;
      }
      result.skipped += plan.skipped;
      try {
        await importPdfArchive(plan.document, plan.pdfs, target);
      } catch (error) {
        job.check();
        result.unreadable.push({ name: plan.document.name, kind: 'pdfs', error });
      }
    }
    return result;
  } finally {
    await FS.deleteAsync(root, { idempotent: true }).catch(error => console.warn('[documentImport] temporary files not removed', error));
    for (const document of documents) {
      if (document.uri.startsWith('file://')) {
        await FS.deleteAsync(document.uri, { idempotent: true }).catch(error => console.warn('[documentImport] picked copy not removed', error));
      }
    }
    release();
    if (firstImported) {
      await recordSuccessfulNoteSave(firstImported).catch(error => console.warn('[documentImport] could not record the import', error));
    }
    // Imported notes are never opened here, so the editor's save hook does not
    // index them; queue them for search the way a restore or sync is picked up.
    if (result.imported) {
      await scheduleLibraryBackfill().catch(error => console.warn('[documentImport] search indexing not scheduled', error));
    }
  }

  /** Extracts the archive's PDFs in batches and recreates its folders under `target`. */
  async function importPdfArchive(document: PickedDocument, planned: PlannedPdf[], target: string | null): Promise<void> {
    const pdfs = planned.map(pdf => ({ ...pdf, folderPath: pdf.folderPath.map(part => part || t.common.untitled) }));
    const { folderFor, created } = await createArchiveFolders(pdfs.map(pdf => pdf.folderPath), target);
    try {
      await extractAndInstall(document, pdfs, folderFor);
    } catch (error) {
      await removeEmptyFolders(created).catch(cleanup => console.warn('[documentImport] empty folders not removed', cleanup));
      throw error;
    }
  }

  async function extractAndInstall(document: PickedDocument, pdfs: PlannedPdf[], folderFor: ArchiveFolders['folderFor']): Promise<void> {
    const native = requirePortableFiles();
    for (const [from, to] of extractionBatches(pdfs.map(pdf => pdf.size))) {
      job.check();
      const batch = pdfs.slice(from, to);
      const staged = batch.map((_, offset) => `z${from + offset}.pdf`);
      const bytes = batch.reduce((sum, pdf) => sum + pdf.size, 0);
      job.report({ phase: 'notebooks', done, total, current: batch[0].title || document.name });
      await native.zipExtract(document.uri, root, batch.map((pdf, index) => ({ entry: pdf.entry, path: staged[index] })), bytes);
      try {
        for (let start = 0; start < batch.length; start += INSTALL_BATCH) {
          job.check();
          await install(batch.slice(start, start + INSTALL_BATCH).map((pdf, index) => ({
            file: root + staged[start + index],
            title: pdf.title,
            folderId: folderFor(pdf.folderPath),
            label: pdf.entry.slice(pdf.entry.lastIndexOf('/') + 1),
          })));
        }
      } finally {
        for (const name of staged) await FS.deleteAsync(root + name, { idempotent: true });
      }
    }
  }
}
