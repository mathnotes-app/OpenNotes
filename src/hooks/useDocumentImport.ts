import { useCallback } from 'react';
import { createPdfNoteFromDocument } from '../services/pdfImportService';
import { pickImportDocuments } from '../services/pdfStorage';
import { isZipDocument } from '../services/portable/pdfArchive';
import { useLibraryTransfer } from './useLibraryTransfer';

/**
 * The library's "+" import. One PDF, photo or text file opens as a new note,
 * as before. Several files, or any .zip, import in the background of a
 * progress panel and stay in the library, which reloads silently as notes
 * arrive; a summary lists anything that could not be imported.
 *
 * `start` rejects only when the picker or a single-file import fails; the
 * calling screen guards against double taps and reports that failure.
 */
export function useDocumentImport(folderId: string | null, openNote: (id: string) => void) {
  const { active, importDocuments, cancel } = useLibraryTransfer();

  /** `title` (from the new-note sheet) names a single imported note; batches keep file names. */
  const start = useCallback(async (title = '') => {
    const picked = await pickImportDocuments();
    if (!picked) return;
    if (picked.length === 1 && !isZipDocument(picked[0].name, picked[0].mimeType)) {
      const meta = await createPdfNoteFromDocument(picked[0], { folderId, title });
      if (meta) openNote(meta.id);
      return;
    }
    await importDocuments(picked, folderId);
  }, [folderId, importDocuments, openNote]);

  return { start, active, cancel };
}
