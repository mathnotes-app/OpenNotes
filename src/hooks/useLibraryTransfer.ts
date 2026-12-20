import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { t } from '../i18n';
import { titleList } from '../components/settings/mirrorStatusText';
import { ArchiveError } from '../services/portable/libraryArchive';
import { exportLibrary, LibraryEmptyError } from '../services/portable/libraryExport';
import { importLibrary, pickLibraryImport } from '../services/portable/libraryImport';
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

function exportSummary(result: Awaited<ReturnType<typeof exportLibrary>>): string {
  const p = t.portable;
  const lines = [p.exportDone(result.notebooks)];
  if (result.skipped.length) lines.push(p.exportSkipped(titleList(p, result.skipped)));
  if (result.withoutPdf.length) lines.push(p.exportWithoutPdf(titleList(p, result.withoutPdf)));
  if (!result.shared) lines.push(p.exportNoShare);
  return lines.join('\n\n');
}

/** "Export all notes" and "Import notes": one job at a time, with progress and cancel. */
export function useLibraryTransfer() {
  const [active, setActive] = useState<ActiveTransfer | null>(null);
  const running = useRef(false);

  const run = useCallback(async (kind: TransferKind, work: (job: LibraryJob) => Promise<string>) => {
    const job = new LibraryJob();
    setActive({ kind, job });
    const failedTitle = kind === 'export' ? t.portable.exportFailedTitle : t.portable.importFailedTitle;
    const doneTitle = kind === 'export' ? t.portable.exportDoneTitle : t.portable.importDoneTitle;
    try {
      const summary = await work(job);
      setActive(null);
      Alert.alert(doneTitle, summary);
    } catch (error) {
      setActive(null);
      const message = transferFailure(error);
      if (message) {
        console.warn(`[useLibraryTransfer] ${kind} failed`, error);
        Alert.alert(failedTitle, message);
      }
    }
  }, []);

  const exportAll = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      await run('export', async job => exportSummary(await exportLibrary(job)));
    } finally {
      running.current = false;
    }
  }, [run]);

  const importNotes = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      let picked;
      try {
        picked = await pickLibraryImport();
      } catch (error) {
        console.warn('[useLibraryTransfer] picker failed', error);
        Alert.alert(t.portable.importFailedTitle, transferFailure(error) ?? t.common.pleaseTryAgain);
        return;
      }
      if (!picked) return;
      const file = picked;
      await run('import', async job => {
        const result = await importLibrary(file, job);
        const lines = [t.portable.importDone(result.imported, result.unchanged)];
        if (result.failed.length) lines.push(t.portable.importFailedList(titleList(t.portable, result.failed)));
        return lines.join('\n\n');
      });
    } finally {
      running.current = false;
    }
  }, [run]);

  const cancel = useCallback(() => active?.job.cancel(), [active]);

  return { active, exportAll, importNotes, cancel };
}
