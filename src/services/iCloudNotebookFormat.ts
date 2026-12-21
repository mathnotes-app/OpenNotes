import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import type { NoteMetadata } from '../types/note';
import { parseCatalog } from './catalogStore.ts';

export const STAGING_DIRECTORY = 'icloud-notebook-staging/';
const ASSET = /^asset-[0-9]+\.(?:png|jpe?g|gif|heic|heif|webp|tiff?|bmp|avif)$/;
const ID = /^[a-zA-Z0-9_-]{1,120}$/;
const VOICE = /^voice-[0-9]{1,16}\.m4a$/;
const MAX_VOICE_CLIPS = 10000;
const TRASHED_PAGE = /^trashed-page-[0-9]{1,6}\.json$/;
const MAX_TRASHED_PAGES = 10000;

export interface DriveManifest {
  version: 1;
  revision: string;
  note: NoteMetadata;
  hasBody: boolean;
  hasPdf: boolean;
  cover?: string;
  /** Voice recordings, "voice-<milliseconds>.m4a". Absent in older packages. */
  voice?: string[];
  /** Deleted pages in Trash, "trashed-page-<n>.json". Library exports only. */
  trashedPages?: string[];
}

export function packageName(title: string, id: string): string {
  if (!ID.test(id)) throw new Error('Invalid notebook identifier');
  const cleaned = Array.from(title.replace(/[/:\\\x00-\x1f\x7f]/g, ' ').trim().replace(/^\.+/, '')).slice(0, 29).join('').trim();
  return `${cleaned || 'Notebook'} — ${id}.opennotes`;
}

/**
 * True only for a top-level notebook package name. Sync reads nothing else, so
 * the "PDFs" folder where internal 1.4 builds kept a PDF copy of every note
 * (nothing writes there any more, and OpenNotes never deletes it: those PDFs
 * belong to the user now) and anything else a user keeps in the OpenNotes folder is
 * never imported or treated as a conflict, even if a provider lists nested items.
 */
export function isSyncedNotebookName(name: string): boolean {
  return typeof name === 'string' && !name.includes('/') && !name.includes('\\') && !name.startsWith('.') &&
    name.toLowerCase().endsWith('.opennotes') && name.length > '.opennotes'.length;
}

export function isNotebookFileUrl(uri: string): boolean {
  if (!/^file:\/\//i.test(uri)) return false;
  try {
    return decodeURIComponent(uri.split(/[?#]/, 1)[0]).replace(/\/+$/, '').toLowerCase().endsWith('.opennotes');
  } catch {
    return false;
  }
}

export function parseDriveManifest(raw: string): DriveManifest {
  const value = JSON.parse(raw);
  if (!value || value.version !== 1 || typeof value.revision !== 'string' || !ID.test(value.revision) ||
      typeof value.hasPdf !== 'boolean' || typeof value.hasBody !== 'boolean' ||
      (value.cover !== undefined && (typeof value.cover !== 'string' || !ASSET.test(value.cover))) ||
      (value.voice !== undefined && (!Array.isArray(value.voice) || value.voice.length > MAX_VOICE_CLIPS ||
        new Set(value.voice).size !== value.voice.length ||
        value.voice.some((name: unknown) => typeof name !== 'string' || !VOICE.test(name)))) ||
      (value.trashedPages !== undefined && !isNameList(value.trashedPages, TRASHED_PAGE, MAX_TRASHED_PAGES))) {
    throw new Error('Invalid OpenNotes notebook');
  }
  const normalized = parseCatalog(JSON.stringify({ notes: [value.note], folders: [] }))?.notes[0];
  if (!normalized || !ID.test(normalized.id) || !Number.isFinite(Date.parse(normalized.updatedAt))) {
    throw new Error('Invalid OpenNotes notebook metadata');
  }
  return {
    version: 1,
    revision: value.revision,
    note: { ...normalized, trashedAt: undefined, folderId: null, thumbnailUri: null, thumbnailVersion: undefined, pdfUri: null, customCoverUri: null },
    hasBody: value.hasBody,
    hasPdf: value.hasPdf,
    cover: value.cover,
    ...(value.voice?.length ? { voice: [...value.voice] } : {}),
    ...(value.trashedPages?.length ? { trashedPages: [...value.trashedPages] } : {}),
  };
}

function isNameList(value: unknown, pattern: RegExp, max: number): value is string[] {
  return Array.isArray(value) && value.length <= max && new Set(value).size === value.length &&
    value.every(name => typeof name === 'string' && pattern.test(name));
}

/** Name of the n-th deleted page inside a package. */
export function trashedPagePackageName(index: number): string {
  const name = `trashed-page-${index}.json`;
  if (!Number.isSafeInteger(index) || index < 0 || !TRASHED_PAGE.test(name)) throw new Error('Too many deleted pages');
  return name;
}

/** "<digits>.m4a" as recorded in the app <-> "voice-<digits>.m4a" inside a package. */
export function voicePackageName(clip: string): string {
  const name = `voice-${clip}`;
  if (!VOICE.test(name)) throw new Error('Invalid voice recording');
  return name;
}

export function voiceClipName(packaged: string): string {
  if (!VOICE.test(packaged)) throw new Error('Invalid voice recording');
  return packaged.slice('voice-'.length);
}

export function validateAssetName(name: string): string {
  if (!ASSET.test(name)) throw new Error('Invalid notebook asset');
  return name;
}

/** Ink of a page without strokes, as the canvas saves it. */
export const EMPTY_PAGE_INK = '{"pages":{}}';

export function mapNotebookAssets(
  value: SerializedNotebookData,
  map: (uri: string) => string,
): SerializedNotebookData {
  if (!value || !Array.isArray(value.pages) || value.pages.length === 0) {
    throw new Error('Invalid notebook pages');
  }
  return {
    ...value,
    pages: value.pages.map(page => {
      if (!page || typeof page.id !== 'string' || (page.data !== undefined && typeof page.data !== 'string')) {
        throw new Error('Invalid notebook page');
      }
      const { previewUri: _, ...withoutPreview } = page;
      return {
        ...withoutPreview,
        // An empty string means no ink; the native document codec only accepts the JSON form.
        ...(page.data === '' ? { data: EMPTY_PAGE_INK } : {}),
        insertedElements: page.insertedElements?.map(element => ({
          ...element,
          sourceUri: typeof element.sourceUri === 'string' && element.sourceUri ? map(element.sourceUri) : undefined,
          renderedImageUri: typeof element.renderedImageUri === 'string' && element.renderedImageUri
            ? map(element.renderedImageUri) : undefined,
        })),
      };
    }),
  };
}
