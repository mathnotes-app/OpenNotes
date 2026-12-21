import { PixelRatio } from 'react-native';
import { batchExportPages, projectDocumentPages, type NotebookPage, type SerializedNotebookData } from '@mathnotes/mobile-ink';
import { resolvePdfRenderUri } from '../services/pdfUtilsModule';
import { pageBackgroundType } from '../utils/paperSpacing';
import {
  assembleIndex,
  inkHash,
  pageContentHash,
  planReindex,
  type IndexedWord,
  type NoteSearchIndex,
  type PageIndex,
} from './indexModel';
import { loadIndex, saveIndex } from './indexStore';
import { inkWordsToPage, pdfWordsToPage, textBoxWordsToPage, type PageSize } from './pageGeometry';
import { layoutTextBoxes, pdfPageWords, recognizeImage, recognizerId } from './searchNative';

export interface IndexableNote {
  id: string;
  updatedAt: string;
  backgroundType: string;
  pdfUri: string | null;
  data: SerializedNotebookData;
  pageSize: PageSize;
}

export interface IndexRunOptions {
  /** Checked between steps; a cancelled run keeps the pages it finished. */
  isCancelled: () => boolean;
  /** Pause between pages, so indexing stays a light background load. */
  pageDelayMs: number;
  onProgress?: (index: NoteSearchIndex) => void;
}

export interface IndexRunResult {
  /** Null when the run was cancelled before it could compare page content. */
  index: NoteSearchIndex | null;
  recognizedPages: number;
  failedPages: number;
  /** Time spent recognizing, excluding the pauses between pages. */
  busyMs: number;
  cancelled: boolean;
}

/** Handwriting is recognized from a 2x render of the page. */
const RECOGNITION_SCALE = 2;
const EMPTY_INK = '{"pages":{}}';
const SAVE_INTERVAL_MS = 4000;
const PROJECTION_BATCH = 8;

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function hasStrokes(payload: string | undefined): boolean {
  if (!payload) return false;
  // Any payload this long holds strokes; parsing it would only block the JS thread.
  if (payload.length > 4096) return true;
  try {
    const pages = (JSON.parse(payload) as { pages?: Record<string, unknown> }).pages;
    return Boolean(pages && Object.keys(pages).length);
  } catch {
    return false;
  }
}

function pdfPageNumber(note: IndexableNote, page: NotebookPage, index: number): number | null {
  if (!note.pdfUri || pageBackgroundType(note.backgroundType, page.pageType, page.pdfPageNumber) !== 'pdf') return null;
  return page.pdfPageNumber ?? index + 1;
}

/** Hashes page by page, yielding between pages so drawing stays responsive. */
async function pageHashes(note: IndexableNote, options: IndexRunOptions): Promise<string[] | null> {
  const ink: string[] = [];
  for (const page of note.data.pages) {
    if (options.isCancelled()) return null;
    ink.push(inkHash(page.data));
    await delay(0);
  }
  const none = inkHash(undefined);
  return note.data.pages.map((page, index) => {
    const pdf = pdfPageNumber(note, page, index);
    return pageContentHash({
      inkHashes: [ink[index - 1] ?? none, ink[index], ink[index + 1] ?? none],
      pdfPage: pdf === null ? null : `${note.pdfUri}#${pdf}`,
      textBoxes: page.textBoxes,
      pageWidth: note.pageSize.width,
      pageHeight: note.pageSize.height,
    });
  });
}

function renderDensity(): number {
  const density = PixelRatio.get();
  return Number.isFinite(density) && density > 0 ? density : 1;
}

/**
 * Engine payloads are page fragments of one continuous drawing in device
 * pixels; projection cuts out each page, including strokes from neighbors.
 * Only the pages from one before the first to one after the last requested
 * page are sent, the same neighborhood the page hashes cover.
 */
async function projectInk(note: IndexableNote, indexes: number[]): Promise<Map<number, string>> {
  const first = Math.max(0, Math.min(...indexes) - 1);
  const last = Math.min(note.data.pages.length - 1, Math.max(...indexes) + 1);
  const payloads = note.data.pages.slice(first, last + 1).map(page => page.data || EMPTY_INK);
  const height = Math.round(note.pageSize.height * renderDensity());
  const projected = await projectDocumentPages(payloads, height, indexes.map(index => index - first));
  if (projected.length !== indexes.length) throw new Error('Ink projection returned the wrong page count');
  return new Map(indexes.map((pageIndex, offset) => [pageIndex, projected[offset]]));
}

async function inkWords(note: IndexableNote, index: number, projected: string | undefined): Promise<IndexedWord[]> {
  if (!hasStrokes(projected)) return [];
  const density = renderDensity();
  const width = Math.round(note.pageSize.width * density);
  const height = Math.round(note.pageSize.height * density);
  const [image] = await batchExportPages([projected as string], ['plain'], width, height, RECOGNITION_SCALE / density, undefined, [index]);
  if (!image) throw new Error(`Page ${index + 1} could not be rendered for recognition`);
  return inkWordsToPage(await recognizeImage(image), note.pageSize);
}

async function textWords(page: NotebookPage): Promise<IndexedWord[]> {
  const laidOut = await layoutTextBoxes(page.textBoxes ?? []);
  return laidOut.flatMap(({ box, words }) => textBoxWordsToPage(words, box));
}

async function recognizePage(
  note: IndexableNote, index: number, pdfUri: string | undefined, projected: string | undefined,
): Promise<IndexedWord[]> {
  const page = note.data.pages[index];
  const pdfPage = pdfPageNumber(note, page, index);
  const pdf = pdfPage !== null && pdfUri ? pdfWordsToPage(await pdfPageWords(pdfUri, pdfPage), note.pageSize) : [];
  return [...pdf, ...await inkWords(note, index, projected), ...await textWords(page)];
}

/**
 * Brings a note's index up to date, recognizing only pages whose content
 * changed. Progress is saved as it goes, so a cancelled run resumes later.
 */
export async function indexNote(note: IndexableNote, options: IndexRunOptions): Promise<IndexRunResult> {
  const [recognizer, existing] = await Promise.all([recognizerId(), loadIndex(note.id)]);
  const order = note.data.pages.map(page => page.id);
  const hashes = await pageHashes(note, options);
  const entries = new Map<string, PageIndex>();
  if (!hashes) return { index: null, recognizedPages: 0, failedPages: 0, busyMs: 0, cancelled: true };
  const plan = planReindex(existing, order.map((pageId, index) => ({ pageId, hash: hashes[index] })), recognizer);
  plan.reuse.forEach((entry, pageId) => entries.set(pageId, entry));
  const pdfUri = plan.pending.length && note.pdfUri ? await resolvePdfRenderUri(note.pdfUri) : undefined;
  let recognizedPages = 0;
  let failedPages = 0;
  let busyMs = 0;
  let lastSave = Date.now();
  let cancelled = false;
  const snapshot = () => assembleIndex(note.id, recognizer, note.updatedAt, order, entries);
  let projected = new Map<number, string>();
  for (let position = 0; position < plan.pending.length; position++) {
    const { pageId, hash } = plan.pending[position];
    if (options.isCancelled()) {
      cancelled = true;
      break;
    }
    const pageIndex = order.indexOf(pageId);
    const started = Date.now();
    try {
      if (!projected.has(pageIndex)) {
        // Project a few pending pages per call, sending only their neighborhood.
        const upcoming = plan.pending.slice(position, position + PROJECTION_BATCH).map(page => order.indexOf(page.pageId));
        const inked = upcoming.filter(candidate => [candidate - 1, candidate, candidate + 1]
          .some(neighbor => hasStrokes(note.data.pages[neighbor]?.data)));
        projected = inked.length ? await projectInk(note, inked) : new Map();
        for (const candidate of upcoming) if (!projected.has(candidate)) projected.set(candidate, EMPTY_INK);
      }
      const words = await recognizePage(note, pageIndex, pdfUri, projected.get(pageIndex));
      entries.set(pageId, { pageId, hash, words });
      recognizedPages++;
    } catch (error) {
      // The page stays pending and is tried again on the next run.
      failedPages++;
      if (__DEV__) console.warn('[search] page recognition failed', note.id, pageId, error);
    }
    busyMs += Date.now() - started;
    if (Date.now() - lastSave >= SAVE_INTERVAL_MS) {
      await saveIndex(snapshot());
      lastSave = Date.now();
    }
    options.onProgress?.(snapshot());
    await delay(options.pageDelayMs);
  }
  const index = snapshot();
  const unchanged = existing && !plan.pending.length && existing.noteUpdatedAt === note.updatedAt &&
    existing.pages.length === order.length;
  if (!unchanged) await saveIndex(index);
  return { index, recognizedPages, failedPages, busyMs, cancelled };
}
