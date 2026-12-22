import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { t } from '../i18n';
import { titleList } from '../components/settings/mirrorStatusText';
import { ArchiveError } from '../services/portable/libraryArchive';
import { exportLibrary, LibraryEmptyError } from '../services/portable/libraryExport';
import { importLibrary, pickLibraryImport } from '../services/portable/libraryImport';
import { importDocuments as importPickedDocuments, type DocumentImportResult } from '../services/portable/documentImport';
import type { PickedDocument } from '../services/pdfStorage';
import { LibraryCancelled, LibraryJob } from '../services/portable/libraryJob';
import { nativeCode } from '../services/portable/portableFilesModule';

export type TransferKind = 'export' | 'import';
export interface ActiveTransfer { kind: TransferKind; job: LibraryJob }

/** User-facing reason for a failed export or import; null when the user cancelled. */
export function transferFailure(error: unknown): string | null {
  if (error instanceof LibraryCancelled) return null;
  const p = t.portable;
  if (error instanceof LibraryEmptyError) return p.exportEmpty;
  if (error instanceof ArchiveError) {
    switch (error.reason) {
      case 'unsafe': return p.archiveUnsafe;
      case 'too-large': return p.archiveTooLarge;
      case 'empty': return p.archiveEmpty;
      case 'malformed': return p.archiveMalformed;
    }
  }
  switch (nativeCode(error)) {
    case 'E_CANCELLED': return null;
    case 'E_FULL': return p.notEnoughSpace;
    case 'E_ARCHIVE_TOO_LARGE': return p.archiveTooLarge;
    case 'E_ARCHIVE_MALFORMED':
    case 'E_ARCHIVE_UNSUPPORTED': return p.archiveMalformed;
    default: return error instanceof Error && error.message ? error.message : t.common.pleaseTryAgain;
  }
}

interface TransferSummary { title: string; message: string }

function exportSummary(result: Awaited<ReturnType<typeof exportLibrary>>): TransferSummary {
  const p = t.portable;
  const lines = [p.exportDone(result.notebooks)];
  if (result.skipped.length) lines.push(p.exportSkipped(titleList(p, result.skipped)));
  if (result.withoutPdf.length) lines.push(p.exportWithoutPdf(titleList(p, result.withoutPdf)));
  if (!result.shared) lines.push(p.exportNoShare);
  return { title: p.exportDoneTitle, message: lines.join('\n\n') };
}

/** Summary of any import; the failure title when nothing came in. */
function importSummary(result: DocumentImportResult): TransferSummary {
  const p = t.portable;
  const lines: string[] = [];
  if (result.imported || result.unchanged || (!result.failed.length && !result.unreadable.length)) {
    lines.push(p.importDone(result.imported, result.unchanged));
  }
  if (result.failed.length) lines.push(p.importFailedList(titleList(p, result.failed)));
  if (result.skipped) lines.push(p.pdfImport.skipped(result.skipped));
  for (const archive of result.unreadable) {
    const empty = archive.error instanceof ArchiveError && archive.error.reason === 'empty' && archive.kind === 'pdfs';
    lines.push(p.pdfImport.fileProblem(archive.name, empty ? p.pdfImport.noPdfs : transferFailure(archive.error) ?? t.common.pleaseTryAgain));
  }
  const nothing = !result.imported && !result.unchanged;
  return { title: nothing && (result.failed.length || result.unreadable.length) ? p.importFailedTitle : p.importDoneTitle, message: lines.join('\n\n') };
}

/** "Export all notes", "Restore from export" and multi-file imports: one job at a time, with progress and cancel. */
export function useLibraryTransfer() {
  const [active, setActive] = useState<ActiveTransfer | null>(null);
  const running = useRef(false);

  /** Runs one transfer with progress; a second request while one runs is ignored. */
  const run = useCallback(async (kind: TransferKind, work: (job: LibraryJob) => Promise<TransferSummary | null>) => {
    if (running.current) return;
    running.current = true;
    const job = new LibraryJob();
    const failedTitle = kind === 'export' ? t.portable.exportFailedTitle : t.portable.importFailedTitle;
    try {
      const summary = await work(job);
      setActive(null);
      if (summary) Alert.alert(summary.title, summary.message);
    } catch (error) {
      setActive(null);
      const message = transferFailure(error);
      if (message) {
        console.warn(`[useLibraryTransfer] ${kind} failed`, error);
        Alert.alert(failedTitle, message);
      }
    } finally {
      running.current = false;
    }
  }, []);

  /** Shows the progress panel for `job` once its work begins (not while a picker is open). */
  const show = useCallback((kind: TransferKind, job: LibraryJob) => setActive({ kind, job }), []);

  const exportAll = useCallback(() => run('export', async job => {
    show('export', job);
    return exportSummary(await exportLibrary(job));
  }), [run, show]);

  const importNotes = useCallback(() => run('import', async job => {
    let picked;
    try {
      picked = await pickLibraryImport();
    } catch (error) {
      console.warn('[useLibraryTransfer] picker failed', error);
      Alert.alert(t.portable.importFailedTitle, transferFailure(error) ?? t.common.pleaseTryAgain);
      return null;
    }
    if (!picked) return null;
    show('import', job);
    const result = await importLibrary(picked, job);
    return importSummary({ ...result, skipped: 0, unreadable: [] });
  }), [run, show]);

  /** Files picked in the library's "+" menu, imported into `folderId` (null: the library root). */
  const importDocuments = useCallback((documents: PickedDocument[], folderId: string | null) => run('import', async job => {
    show('import', job);
    return importSummary(await importPickedDocuments(documents, folderId, job));
  }), [run, show]);

  const cancel = useCallback(() => active?.job.cancel(), [active]);

  return { active, exportAll, importNotes, importDocuments, cancel };
}
