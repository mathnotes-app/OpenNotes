// Plans the import of a .zip of PDFs, for example a GoodNotes or Notability
// library exported as PDFs. Pure: loads under `node --test`.
//
// Every entry is untrusted. As with OpenNotes exports (libraryArchive.ts), an
// archive with absolute paths, "..", backslashes or links is rejected
// outright, sizes are capped before anything is extracted (the native
// extractor enforces them again while inflating), and only PDFs are extracted,
// each to a path OpenNotes chooses, never to a name from the archive.
import {
  ArchiveError, DEFAULT_LIMITS, checkArchiveExpansion, isLibraryManifestEntry, isPackageEntry, validateArchiveEntries,
  type ArchiveEntry, type ArchiveLimits,
} from './libraryArchive.ts';
import { PDF_EXTENSION } from './fileNames.ts';

export interface PdfArchiveLimits extends ArchiveLimits {
  maxPdfs: number;
  /** Folder levels above a PDF. Deeper archives are rejected rather than flattened. */
  maxDepth: number;
  /** Characters kept from a folder name or a note title. */
  maxNameLength: number;
}

export const PDF_ARCHIVE_LIMITS: PdfArchiveLimits = {
  ...DEFAULT_LIMITS,
  maxPdfs: 20_000,
  maxDepth: 32,
  maxNameLength: 200,
};

export interface PlannedPdf {
  /** Archive entry name to extract. */
  entry: string;
  /** Note title: the file name without ".pdf"; empty when it has none. */
  title: string;
  /** Folder names from the archive root down to the PDF; a blank name is empty (the caller names it). */
  folderPath: string[];
  size: number;
}

export interface PdfArchivePlan {
  pdfs: PlannedPdf[];
  /** Files that are not PDFs (system clutter such as __MACOSX or .DS_Store is not counted). */
  skipped: number;
  totalBytes: number;
}

/** macOS resource forks, Finder and Windows Explorer clutter, and hidden files. */
function isSystemClutter(parts: string[]): boolean {
  const leaf = parts[parts.length - 1].toLowerCase();
  return parts[0] === '__MACOSX' || parts.some(part => part.startsWith('.')) ||
    leaf === 'thumbs.db' || leaf === 'desktop.ini';
}

function displayName(value: string, limit: number): string {
  return Array.from(value.normalize('NFC').replace(/\s+/g, ' ').trim()).slice(0, limit).join('').trim();
}

const ZIP_MIME_TYPES = ['application/zip', 'application/x-zip-compressed'];

/** Picker filter for a .zip on Android, where some providers report one as a generic binary. */
export const ANDROID_ZIP_PICKER_TYPES = [...ZIP_MIME_TYPES, 'application/octet-stream'];

/** True for a zip picked by the user, by name or type. */
export function isZipDocument(name: string, mimeType?: string | null): boolean {
  return /\.zip$/i.test(name) || (!!mimeType && ZIP_MIME_TYPES.includes(mimeType));
}

/**
 * True when the archive is an OpenNotes export (it has library.json or a
 * notebook package), which goes through the lossless restore instead.
 */
export function isOpenNotesArchive(entries: ArchiveEntry[]): boolean {
  return entries.some(entry => {
    if (entry.isDirectory || entry.name.startsWith('__MACOSX/')) return false;
    const parts = entry.name.split('/');
    return isLibraryManifestEntry(entry.name) || (parts[parts.length - 1] === 'manifest.json' && isPackageEntry(parts));
  });
}

/** Chooses the PDFs to import and the folders they go in. Throws ArchiveError. */
export function planPdfArchive(entries: ArchiveEntry[], archiveBytes: number, limits: PdfArchiveLimits = PDF_ARCHIVE_LIMITS): PdfArchivePlan {
  const pdfs: PlannedPdf[] = [];
  let skipped = 0;
  let totalBytes = 0;
  for (const entry of validateArchiveEntries(entries, limits)) {
    const parts = entry.name.split('/');
    if (isSystemClutter(parts)) continue;
    const leaf = parts[parts.length - 1];
    if (!leaf.toLowerCase().endsWith(PDF_EXTENSION)) {
      skipped++;
      continue;
    }
    if (parts.length - 1 > limits.maxDepth) throw new ArchiveError('too-large', 'The archive’s folders are nested too deeply');
    pdfs.push({
      entry: entry.name,
      title: displayName(leaf.slice(0, -PDF_EXTENSION.length), limits.maxNameLength),
      folderPath: parts.slice(0, -1).map(part => displayName(part, limits.maxNameLength)),
      size: entry.size,
    });
    totalBytes += entry.size;
    if (pdfs.length > limits.maxPdfs) throw new ArchiveError('too-large', 'The archive has too many PDFs');
  }
  checkArchiveExpansion(totalBytes, archiveBytes, limits);
  if (!pdfs.length) throw new ArchiveError('empty', 'The archive contains no PDFs');
  pdfs.sort((a, b) => (a.entry < b.entry ? -1 : a.entry > b.entry ? 1 : 0));
  return { pdfs, skipped, totalBytes };
}
