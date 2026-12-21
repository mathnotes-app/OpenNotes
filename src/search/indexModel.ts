/**
 * The persisted per-note search index and its incremental update plan.
 * Pure: loads under `node --test`.
 *
 * One file per note holds every page's recognized words with page-relative
 * boxes in page points (820 wide; the height follows the note's page size).
 * A page is re-recognized only when its content hash changes, which covers
 * the page size; the recognizer key covers the platform recognizer and its
 * languages, so changing either rebuilds the whole note.
 */

export const SEARCH_INDEX_VERSION = 1;

/** Where a word came from: handwriting, the PDF text layer, or a text box. */
export type WordSource = 'ink' | 'pdf' | 'text';

export interface IndexedWord {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  source: WordSource;
  /** Text box id for typed text, so phrases never span two boxes. */
  group?: string;
}

export interface PageIndex {
  pageId: string;
  hash: string;
  words: IndexedWord[];
}

export interface NoteSearchIndex {
  version: number;
  noteId: string;
  recognizer: string;
  /** The note's updatedAt when indexed: an unchanged note needs no rehash. */
  noteUpdatedAt: string;
  pages: PageIndex[];
}

type StoredWord = [string, number, number, number, number, 'i' | 'p' | 't', string?];

const SOURCE_CODES: Record<WordSource, 'i' | 'p' | 't'> = { ink: 'i', pdf: 'p', text: 't' };
const SOURCE_BY_CODE: Record<string, WordSource> = { i: 'ink', p: 'pdf', t: 'text' };

const round = (value: number) => Math.round(value * 10) / 10;

/** Compact JSON: word tuples with coordinates rounded to 0.1 pt. */
export function serializeIndex(index: NoteSearchIndex): string {
  return JSON.stringify({
    v: index.version,
    noteId: index.noteId,
    recognizer: index.recognizer,
    noteUpdatedAt: index.noteUpdatedAt,
    pages: index.pages.map(page => ({
      id: page.pageId,
      hash: page.hash,
      words: page.words.map((word): StoredWord => {
        const tuple: StoredWord = [word.text, round(word.x), round(word.y), round(word.width), round(word.height),
          SOURCE_CODES[word.source]];
        if (word.group !== undefined) tuple.push(word.group);
        return tuple;
      }),
    })),
  });
}

export const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A box with finite coordinates and a non-negative size. */
export function isBox(x: unknown, y: unknown, width: unknown, height: unknown): boolean {
  return finite(x) && finite(y) && finite(width) && finite(height) && width >= 0 && height >= 0;
}

function parseWord(raw: unknown): IndexedWord | null {
  if (!Array.isArray(raw) || raw.length < 6 || raw.length > 7) return null;
  const [text, x, y, width, height, code, group] = raw as unknown[];
  const source = typeof code === 'string' ? SOURCE_BY_CODE[code] : undefined;
  if (typeof text !== 'string' || !text || !isBox(x, y, width, height) || !source ||
      (group !== undefined && typeof group !== 'string')) return null;
  const box = { text, x: x as number, y: y as number, width: width as number, height: height as number, source };
  return group === undefined ? box : { ...box, group };
}

/**
 * Parses a stored index. Returns null for anything malformed, from another
 * note, or from another format version: the caller rebuilds instead of
 * trusting partial data.
 */
export function parseIndex(json: string, noteId: string): NoteSearchIndex | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as { v?: unknown; noteId?: unknown; recognizer?: unknown; noteUpdatedAt?: unknown; pages?: unknown };
  if (value.v !== SEARCH_INDEX_VERSION || value.noteId !== noteId || typeof value.recognizer !== 'string' ||
      typeof value.noteUpdatedAt !== 'string' || !Array.isArray(value.pages)) return null;
  const pages: PageIndex[] = [];
  const seen = new Set<string>();
  for (const page of value.pages as unknown[]) {
    if (!page || typeof page !== 'object') return null;
    const { id, hash, words } = page as { id?: unknown; hash?: unknown; words?: unknown };
    if (typeof id !== 'string' || !id || seen.has(id) || typeof hash !== 'string' || !hash || !Array.isArray(words)) return null;
    const parsed: IndexedWord[] = [];
    for (const word of words) {
      const next = parseWord(word);
      if (!next) return null;
      parsed.push(next);
    }
    seen.add(id);
    pages.push({ pageId: id, hash, words: parsed });
  }
  return { version: SEARCH_INDEX_VERSION, noteId, recognizer: value.recognizer, noteUpdatedAt: value.noteUpdatedAt, pages };
}

/** cyrb53: a fast 53-bit string hash with good dispersion. */
export function hashString(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Two independent seeds make an accidental collision on both negligible. */
function doubleHash(text: string): string {
  return `${hashString(text)}.${hashString(text, 0x9e3779b9)}`;
}

/** Hash of one page's own ink payload; cheap enough to run on every page. */
export function inkHash(data: string | undefined): string {
  const ink = data ?? '';
  return `${ink.length}.${doubleHash(ink)}`;
}

/** The searchable inputs of one page; anything else cannot change its words. */
export interface PageContent {
  /**
   * Ink hashes of the previous page, this page and the next page: strokes
   * that cross a page break are drawn, and recognized, on both pages.
   */
  inkHashes: [string, string, string];
  /** PDF identity and page number when the page shows a PDF page. */
  pdfPage: string | null;
  textBoxes?: Array<{ id: string; content?: string; x: number; y: number; width?: number; height?: number; fontSize?: number }>;
  pageWidth: number;
  pageHeight: number;
}

export function pageContentHash(page: PageContent): string {
  const boxes = (page.textBoxes ?? []).filter(box => box.content)
    .map(box => [box.id, box.content, box.x, box.y, box.width ?? '', box.height ?? '', box.fontSize ?? ''].join('\u0001'))
    .join('\u0002');
  const rest = [page.pdfPage ?? '', boxes, page.pageWidth, page.pageHeight].join('\u0003');
  return `${page.inkHashes.join('/')}.${doubleHash(rest)}`;
}

export interface ReindexPlan {
  /** Entries whose content is unchanged, keyed by page id. */
  reuse: Map<string, PageIndex>;
  /** Pages to recognize, in document order. */
  pending: Array<{ pageId: string; hash: string }>;
}

/**
 * Decides which pages must be recognized again. Removed pages are dropped;
 * a missing index or a different recognizer rebuilds every page.
 */
export function planReindex(
  existing: NoteSearchIndex | null,
  pages: Array<{ pageId: string; hash: string }>,
  recognizer: string,
): ReindexPlan {
  const reuse = new Map<string, PageIndex>();
  const pending: Array<{ pageId: string; hash: string }> = [];
  const previous = existing && existing.recognizer === recognizer
    ? new Map(existing.pages.map(page => [page.pageId, page])) : new Map<string, PageIndex>();
  for (const page of pages) {
    const entry = previous.get(page.pageId);
    if (entry && entry.hash === page.hash) reuse.set(page.pageId, entry);
    else pending.push(page);
  }
  return { reuse, pending };
}

/** Marks a page that is listed in document order but not recognized yet. */
export const PENDING_PAGE_HASH = 'pending';

/**
 * Assembles the index in document order. Pages without an entry yet are kept
 * as pending placeholders, so page numbers stay right while indexing runs.
 */
export function assembleIndex(
  noteId: string,
  recognizer: string,
  noteUpdatedAt: string,
  pageOrder: string[],
  entries: Map<string, PageIndex>,
): NoteSearchIndex {
  const pages = pageOrder.map(pageId => entries.get(pageId) ?? { pageId, hash: PENDING_PAGE_HASH, words: [] });
  return { version: SEARCH_INDEX_VERSION, noteId, recognizer, noteUpdatedAt, pages };
}

/** True when every page has been recognized. */
export function isIndexComplete(index: NoteSearchIndex): boolean {
  return index.pages.every(page => page.hash !== PENDING_PAGE_HASH);
}
