// Layout of the library export (.zip) and validation of archives to import.
// Pure: loads under `node --test`. The format is specified in
// docs/opennotes-format.md; keep the two in step.
import type { FolderMetadata, NoteMetadata } from '../../types/note';
import {
  firstFreePath, folderSegments, PACKAGE_EXTENSION, pathKey, PDF_EXTENSION, safeRelativePath, sanitizeComponent,
} from './fileNames.ts';

export const LIBRARY_FORMAT = 'opennotes-library';
export const LIBRARY_MANIFEST = 'library.json';
export const PDF_DIRECTORY = 'PDF';
export const NOTEBOOK_DIRECTORY = 'Notebooks';
/** Files allowed inside a notebook package. Anything else is ignored on import. */
export const PACKAGE_FILE = /^(?:manifest\.json|body\.json|source\.pdf|asset-[0-9]{1,6}\.(?:png|jpe?g|gif|heic|heif|webp|tiff?|bmp|avif)|voice-[0-9]{1,16}\.m4a|trashed-page-[0-9]{1,6}\.json)$/;

export interface ArchiveLimits {
  maxEntries: number;
  maxNotebooks: number;
  maxFolders: number;
  maxManifestBytes: number;
  /** body.json and deleted pages are parsed in memory, so they get a far smaller cap than other files. */
  maxBodyBytes: number;
  maxEntryBytes: number;
  maxTotalBytes: number;
  /**
   * Declared bytes per archive byte. Real libraries are mostly PDFs, images
   * and audio that barely compress; a zip bomb (including one whose entries
   * share compressed data) declares far more than this.
   */
  maxExpansion: number;
  /** Total any archive may declare regardless of its own size. */
  minExpansionAllowance: number;
}

export const DEFAULT_LIMITS: ArchiveLimits = {
  maxEntries: 200_000,
  maxNotebooks: 20_000,
  maxFolders: 20_000,
  maxManifestBytes: 128 * 1024,
  maxBodyBytes: 256 * 1024 * 1024,
  maxEntryBytes: 4 * 1024 * 1024 * 1024,
  maxTotalBytes: 64 * 1024 * 1024 * 1024,
  maxExpansion: 100,
  minExpansionAllowance: 64 * 1024 * 1024,
};

export interface LibraryFolderRecord {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryNoteRecord {
  id: string;
  folderId: string | null;
  /** Package directory, relative to library.json. */
  package: string;
  /** PDF rendering, relative to library.json; absent when it could not be rendered. */
  pdf?: string;
}

export interface LibraryManifest {
  format: typeof LIBRARY_FORMAT;
  version: 1;
  exportedAt: string;
  app: string;
  folders: LibraryFolderRecord[];
  notes: LibraryNoteRecord[];
}

export interface ExportLayoutItem { note: NoteMetadata; package: string; pdf: string }

/** Archive paths for every live note, mirroring the library's folders. */
export function exportLayout(notes: NoteMetadata[], folders: FolderMetadata[]): ExportLayoutItem[] {
  const live = notes.filter(note => !note.trashedAt)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1));
  const takenPackages = new Set<string>();
  const takenPdfs = new Set<string>();
  return live.map(note => {
    const directory = folderSegments(folders, note.folderId);
    const base = sanitizeComponent(note.title);
    const pkg = firstFreePath([NOTEBOOK_DIRECTORY, ...directory], base, PACKAGE_EXTENSION, takenPackages);
    const pdf = firstFreePath([PDF_DIRECTORY, ...directory], base, PDF_EXTENSION, takenPdfs);
    takenPackages.add(pathKey(pkg));
    takenPdfs.add(pathKey(pdf));
    return { note, package: pkg, pdf };
  });
}

/** Live folders exactly as the catalog holds them, so a restore keeps ids and dates. */
export function folderRecords(folders: FolderMetadata[]): LibraryFolderRecord[] {
  return folders.filter(folder => !folder.trashedAt).map(({ id, name, parentId, createdAt, updatedAt }) =>
    ({ id, name, parentId, createdAt, updatedAt }));
}

export interface ArchiveEntry {
  name: string;
  size: number;
  isDirectory: boolean;
  isSymlink: boolean;
}

export interface PlannedPackage {
  /** Package directory inside the archive. */
  path: string;
  /** Archive entry name -> file name inside the staged package. */
  files: Map<string, string>;
  /** Folder names from the archive's Notebooks/ directory, for archives without library.json. */
  folderPath: string[];
}

export interface ImportPlan {
  /** Entry name of library.json, if the archive has one. */
  manifestEntry: string | null;
  /** Prefix (possibly empty) that library.json paths are relative to. */
  root: string;
  packages: PlannedPackage[];
  totalBytes: number;
}

export class ArchiveError extends Error {
  readonly reason: 'unsafe' | 'too-large' | 'empty' | 'malformed';
  constructor(reason: ArchiveError['reason'], message: string) {
    super(message);
    this.name = 'ArchiveError';
    this.reason = reason;
  }
}

/**
 * Chooses which archive entries to extract and where. Every name is untrusted:
 * an archive with absolute paths, "..", backslashes or links is rejected
 * outright, and only package files and library.json are ever extracted.
 */
/**
 * Checks every entry of an untrusted archive before anything is planned:
 * entry count, paths (absolute, "..", backslashes, links), per-entry size and
 * duplicate names. Returns the file entries (directories left out).
 */
export function validateArchiveEntries(entries: ArchiveEntry[], limits: ArchiveLimits): ArchiveEntry[] {
  if (entries.length > limits.maxEntries) throw new ArchiveError('too-large', 'The archive has too many files');
  for (const entry of entries) {
    const name = entry.isDirectory ? entry.name.replace(/\/$/, '') : entry.name;
    if (entry.isSymlink || (name && !safeRelativePath(name))) {
      throw new ArchiveError('unsafe', 'The archive contains unsafe file paths');
    }
    if (!Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > limits.maxEntryBytes) {
      throw new ArchiveError('too-large', 'A file in the archive is too large');
    }
  }
  const files = entries.filter(entry => !entry.isDirectory && !entry.name.endsWith('/'));
  const seen = new Set<string>();
  for (const entry of files) {
    const key = pathKey(entry.name);
    if (seen.has(key)) throw new ArchiveError('malformed', 'The archive contains duplicate files');
    seen.add(key);
  }
  return files;
}

/** Caps what the planned entries inflate to, in total and relative to the archive's size. */
export function checkArchiveExpansion(totalBytes: number, archiveBytes: number, limits: ArchiveLimits): void {
  if (totalBytes > limits.maxTotalBytes) throw new ArchiveError('too-large', 'The archive is too large');
  if (totalBytes > Math.max(limits.minExpansionAllowance, archiveBytes * limits.maxExpansion)) {
    throw new ArchiveError('too-large', 'The archive expands to more data than it can contain');
  }
}

/** library.json at the archive root or one folder down (a zip of the export folder). */
export function isLibraryManifestEntry(name: string): boolean {
  return /^(?:[^/]+\/)?library\.json$/.test(name) && !name.startsWith('__MACOSX/');
}

/** True when the entry's folder (split into `parts`) is a notebook package. */
export function isPackageEntry(parts: string[]): boolean {
  return parts.length >= 2 && parts[parts.length - 2].toLowerCase().endsWith(PACKAGE_EXTENSION);
}

export function planImport(entries: ArchiveEntry[], archiveBytes: number, limits: ArchiveLimits = DEFAULT_LIMITS): ImportPlan {
  const files = validateArchiveEntries(entries, limits);

  const manifests = files.filter(entry => isLibraryManifestEntry(entry.name));
  if (manifests.length > 1) throw new ArchiveError('malformed', 'The archive contains more than one library');
  const manifestEntry = manifests[0] ?? null;
  if (manifestEntry && manifestEntry.size > limits.maxManifestBytes * 64) {
    throw new ArchiveError('too-large', 'The library description is too large');
  }
  const root = manifestEntry ? manifestEntry.name.slice(0, -LIBRARY_MANIFEST.length) : '';

  const packages = new Map<string, PlannedPackage>();
  let totalBytes = manifestEntry?.size ?? 0;
  for (const entry of files) {
    if (entry.name.startsWith('__MACOSX/')) continue;
    const parts = entry.name.split('/');
    if (parts.length < 2) continue;
    const directory = parts.slice(0, -1);
    const leaf = parts[parts.length - 1];
    if (!isPackageEntry(parts) || !PACKAGE_FILE.test(leaf)) continue;
    if (directory.slice(0, -1).some(part => part.toLowerCase().endsWith(PACKAGE_EXTENSION))) continue;
    if (leaf === 'manifest.json' && entry.size > limits.maxManifestBytes) {
      throw new ArchiveError('too-large', 'A notebook description is too large');
    }
    if ((leaf === 'body.json' || leaf.startsWith('trashed-page-')) && entry.size > limits.maxBodyBytes) {
      throw new ArchiveError('too-large', 'A notebook is too large');
    }
    const path = directory.join('/');
    let planned = packages.get(path);
    if (!planned) {
      const relative = path.startsWith(root) ? path.slice(root.length).split('/') : directory;
      const inside = relative[0] === NOTEBOOK_DIRECTORY ? relative.slice(1) : relative;
      planned = { path, files: new Map(), folderPath: inside.slice(0, -1) };
      packages.set(path, planned);
    }
    planned.files.set(entry.name, leaf);
    totalBytes += entry.size;
  }
  const complete = [...packages.values()].filter(item => [...item.files.values()].includes('manifest.json'));
  if (complete.length > limits.maxNotebooks) throw new ArchiveError('too-large', 'The archive has too many notebooks');
  checkArchiveExpansion(totalBytes, archiveBytes, limits);
  if (!complete.length) throw new ArchiveError('empty', 'The archive contains no OpenNotes notebooks');
  complete.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { manifestEntry: manifestEntry?.name ?? null, root, packages: complete, totalBytes };
}

const ID = /^[A-Za-z0-9_-]{1,120}$/;
const isString = (value: unknown): value is string => typeof value === 'string';

/** Validates library.json. Untrusted: returns null rather than throwing on damage. */
export function parseLibraryManifest(raw: string, limits: ArchiveLimits = DEFAULT_LIMITS): LibraryManifest | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  const v = value as Partial<LibraryManifest> | null;
  if (!v || v.format !== LIBRARY_FORMAT || v.version !== 1 || !Array.isArray(v.folders) || !Array.isArray(v.notes)) return null;
  if (v.folders.length > limits.maxFolders || v.notes.length > limits.maxNotebooks) return null;
  const folders: LibraryFolderRecord[] = [];
  const folderIds = new Set<string>();
  for (const item of v.folders as unknown[]) {
    const f = item as Partial<LibraryFolderRecord>;
    if (!f || !isString(f.id) || !ID.test(f.id) || folderIds.has(f.id) || !isString(f.name)) continue;
    folderIds.add(f.id);
    folders.push({
      id: f.id,
      name: f.name.trim().slice(0, 500) || 'Folder',
      parentId: isString(f.parentId) ? f.parentId : null,
      createdAt: isString(f.createdAt) && Number.isFinite(Date.parse(f.createdAt)) ? f.createdAt : new Date(0).toISOString(),
      updatedAt: isString(f.updatedAt) && Number.isFinite(Date.parse(f.updatedAt)) ? f.updatedAt : new Date(0).toISOString(),
    });
  }
  // A parent outside the archive puts the folder at the root.
  for (const folder of folders) if (folder.parentId && !folderIds.has(folder.parentId)) folder.parentId = null;
  const notes: LibraryNoteRecord[] = [];
  for (const item of v.notes as unknown[]) {
    const n = item as Partial<LibraryNoteRecord>;
    if (!n || !isString(n.id) || !isString(n.package) || !safeRelativePath(n.package)) continue;
    notes.push({
      id: n.id,
      folderId: isString(n.folderId) && folderIds.has(n.folderId) ? n.folderId : null,
      package: n.package,
      ...(isString(n.pdf) && safeRelativePath(n.pdf) ? { pdf: n.pdf } : {}),
    });
  }
  return {
    format: LIBRARY_FORMAT, version: 1,
    exportedAt: isString(v.exportedAt) ? v.exportedAt : '',
    app: isString(v.app) ? v.app : '',
    folders, notes,
  };
}

/**
 * Folder chains for archives without a usable library.json: one record per
 * distinct path under Notebooks/, with deterministic synthetic ids.
 */
export function foldersFromPaths(paths: string[][], now: string): { folders: LibraryFolderRecord[]; idFor: (path: string[]) => string | null } {
  const byKey = new Map<string, LibraryFolderRecord>();
  const keyOf = (path: string[]) => path.join('/');
  for (const path of paths) {
    for (let depth = 1; depth <= path.length; depth++) {
      const key = keyOf(path.slice(0, depth));
      if (byKey.has(key)) continue;
      byKey.set(key, {
        id: `path:${key}`,
        name: path[depth - 1],
        parentId: depth > 1 ? `path:${keyOf(path.slice(0, depth - 1))}` : null,
        createdAt: now, updatedAt: now,
      });
    }
  }
  return { folders: [...byKey.values()], idFor: path => (path.length ? `path:${keyOf(path)}` : null) };
}

export const LIBRARY_README = 'README.txt';

/** library.json for an export. `written` holds the notes whose package made it into the archive. */
export function libraryManifest(
  written: Array<{ item: ExportLayoutItem; hasPdf: boolean }>, folders: FolderMetadata[], exportedAt: string, app: string,
): LibraryManifest {
  const records = folderRecords(folders);
  const live = new Set(records.map(folder => folder.id));
  return {
    format: LIBRARY_FORMAT,
    version: 1,
    exportedAt,
    app,
    folders: records,
    notes: written.map(({ item, hasPdf }) => ({
      id: item.note.id,
      // A note in a trashed folder sits at the root, as its file paths do.
      folderId: item.note.folderId && live.has(item.note.folderId) ? item.note.folderId : null,
      package: item.package,
      ...(hasPdf ? { pdf: item.pdf } : {}),
    })),
  };
}

/** Plain-text guide placed at the top of every library export. */
export function libraryReadme(exportedAt: string, app: string): string {
  return [
    'OpenNotes library export',
    '',
    `Exported ${exportedAt} by ${app}.`,
    '',
    `${PDF_DIRECTORY}/  Every notebook as a PDF, in the same folders as in the app.`,
    '      Open these in any PDF reader. They are a copy for reading and printing.',
    '',
    `${NOTEBOOK_DIRECTORY}/  Every notebook as a lossless .opennotes package (a folder of`,
    '      JSON, images, the original PDF, voice recordings and the deleted pages',
    '      in its Trash). Restore everything in OpenNotes with Settings > Files &',
    '      export > Restore from export, choosing this .zip.',
    '',
    `${LIBRARY_MANIFEST}  Folder structure and the list of notebooks.`,
    '',
    'The format is documented openly:',
    'https://github.com/mathnotes-app/OpenNotes/blob/main/docs/opennotes-format.md',
    '',
  ].join('\n');
}

/**
 * Index ranges of packages to extract together, bounded by count and declared
 * size, so cancel stays responsive without re-reading a huge archive too often.
 */
export function extractionBatches(sizes: number[], maxPackages = 40, maxBytes = 512 * 1024 * 1024): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let from = 0;
  let bytes = 0;
  for (let index = 0; index < sizes.length; index++) {
    const full = index - from >= maxPackages || (index > from && bytes + sizes[index] > maxBytes);
    if (full) {
      out.push([from, index]);
      from = index;
      bytes = 0;
    }
    bytes += sizes[index];
  }
  if (from < sizes.length) out.push([from, sizes.length]);
  return out;
}

/** "OpenNotes Library 2026-12-20.zip", in local time. */
export function libraryArchiveName(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `OpenNotes Library ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`;
}
