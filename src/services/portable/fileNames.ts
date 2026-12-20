// Portable file and folder names for PDFs and notebook packages written
// outside the app (a picked folder, iCloud Drive, a .zip). Pure: loads under
// plain `node --test`.
//
// Names must survive every file system a user might sync to: APFS and
// File Provider extensions on iOS, Android storage providers, and Windows,
// macOS or Linux through Syncthing and similar tools. So the rules are the
// strictest common subset: no Windows-reserved characters or device names, no
// trailing dots or spaces, no leading dots (hidden files), NFC normalization,
// and a bounded UTF-8 length. Comparisons are case-insensitive because most of
// those file systems are.
import type { FolderMetadata } from '../../types/note';

/** UTF-8 bytes kept from a title. Leaves room for " (9999).opennotes" under the 255-byte limit. */
export const MAX_NAME_BYTES = 180;
export const PDF_EXTENSION = '.pdf';
export const PACKAGE_EXTENSION = '.opennotes';
const FALLBACK = 'Untitled';
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?$/i;
// Windows-reserved punctuation, path separators and every control character.
const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f\u007f-\u009f]/g;
// Bidirectional overrides can disguise an extension ("txt.pdf" shown as
// "fdp.txt"); zero-width characters make names look identical.
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

function utf8Length(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

function truncateUtf8(value: string, maxBytes: number): string {
  let out = '';
  let bytes = 0;
  for (const char of value) {
    const size = utf8Length(char);
    if (bytes + size > maxBytes) break;
    out += char;
    bytes += size;
  }
  return out;
}

/**
 * One safe path component from a user-visible name. Never empty, never "." or
 * "..", never hidden, never a Windows device name, never ending in a dot or
 * space. The result is stable: sanitizing it again returns it unchanged.
 */
export function sanitizeComponent(name: string, fallback = FALLBACK): string {
  let value = (typeof name === 'string' ? name : '').normalize('NFC')
    .replace(INVISIBLE, '')
    .replace(FORBIDDEN, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+/, '');
  value = truncateUtf8(value, MAX_NAME_BYTES).replace(/[.\s]+$/, '');
  if (!value) return fallback;
  // Windows reserves the stem before the first dot ("nul.pdf" too).
  if (WINDOWS_RESERVED.test(value)) value = `_${value}`;
  return value;
}

/**
 * A folder component. A folder whose name ends in ".opennotes" or ".pdf"
 * would look like a notebook package or a document to Files and to the
 * importer, so those get a trailing marker.
 */
export function sanitizeFolderName(name: string): string {
  const value = sanitizeComponent(name, 'Folder');
  return /\.(?:opennotes|pdf)$/i.test(value) ? `${value} folder` : value;
}

/** Key for collision checks on case-insensitive, normalizing file systems. */
export function pathKey(path: string): string {
  return path.normalize('NFC').toLowerCase();
}

/**
 * Sanitized folder names from the library root down to `folderId`. Notes in a
 * folder that is missing or in Trash land at the root, like the library does.
 */
export function folderSegments(folders: FolderMetadata[], folderId: string | null): string[] {
  if (!folderId) return [];
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const chain: FolderMetadata[] = [];
  const seen = new Set<string>();
  let current = byId.get(folderId);
  while (current) {
    if (current.trashedAt || seen.has(current.id)) return [];
    seen.add(current.id);
    chain.unshift(current);
    if (current.parentId === null) break;
    const parent = byId.get(current.parentId);
    // A dangling parent is treated as the root, matching flattenFolderTree.
    if (!parent) break;
    current = parent;
  }
  return chain.map(folder => sanitizeFolderName(folder.name));
}

/** "<dir>/<base>.pdf", or "<dir>/<base> (n).pdf" for the n-th duplicate. */
export function numberedPath(directory: string[], base: string, extension: string, n: number): string {
  const leaf = n <= 1 ? `${base}${extension}` : `${base} (${n})${extension}`;
  return [...directory, leaf].join('/');
}

/** The first numbered path not in `taken` (keys from pathKey). */
export function firstFreePath(
  directory: string[], base: string, extension: string, taken: ReadonlySet<string>,
): string {
  for (let n = 1; ; n++) {
    const candidate = numberedPath(directory, base, extension, n);
    if (!taken.has(pathKey(candidate))) return candidate;
  }
}

/**
 * Validates a relative path that came from outside the app (an archive entry
 * or a stored manifest). Returns its components, or null when it could escape
 * the destination: absolute paths, drive letters, "." or "..", empty
 * components, backslashes, NUL and control characters are all rejected.
 */
export function safeRelativePath(path: string): string[] | null {
  if (typeof path !== 'string' || !path || path.length > 4096) return null;
  if (path.startsWith('/') || /^[A-Za-z]:/.test(path) || path.includes('\\')) return null;
  if (/[\u0000-\u001f\u007f]/.test(path)) return null;
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || utf8Length(part) > 255)) return null;
  return parts;
}
