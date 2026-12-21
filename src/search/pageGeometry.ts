/**
 * Maps words reported by the native recognizers into page points.
 * Pure: loads under `node --test`.
 */
import { joinWords } from './normalize.ts';
import { isBox, finite, type IndexedWord } from './indexModel.ts';

export interface PageSize {
  width: number;
  height: number;
}

/** A word as the native modules report it. */
export interface NativeWord {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NativePdfPage {
  width: number;
  height: number;
  words: NativeWord[];
}

function readWord(raw: unknown): NativeWord | null {
  if (!raw || typeof raw !== 'object') return null;
  const { text, x, y, width, height } = raw as Record<string, unknown>;
  if (typeof text !== 'string' || !text.trim() || !isBox(x, y, width, height)) return null;
  return { text: text.trim(), x: x as number, y: y as number, width: width as number, height: height as number };
}

/** Validates a native word list; malformed entries are dropped, not trusted. */
export function readNativeWords(raw: unknown): NativeWord[] {
  if (!Array.isArray(raw)) throw new Error('Recognizer returned no word list');
  return raw.map(readWord).filter((word): word is NativeWord => word !== null);
}

export function readNativePdfPage(raw: unknown): NativePdfPage {
  if (!raw || typeof raw !== 'object') throw new Error('PDF text reader returned no page');
  const { width, height, words } = raw as Record<string, unknown>;
  if (!finite(width) || !finite(height) || width <= 0 || height <= 0) throw new Error('PDF page has no size');
  return { width, height, words: readNativeWords(words) };
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Maps words with boxes normalized to 0...1 into `rect`. */
export function placeWords(words: NativeWord[], rect: Rect): NativeWord[] {
  return words.map(word => ({
    text: word.text,
    x: rect.x + word.x * rect.width,
    y: rect.y + word.y * rect.height,
    width: word.width * rect.width,
    height: word.height * rect.height,
  }));
}

/** Handwriting: the recognized image covers the whole page. */
export function inkWordsToPage(words: NativeWord[], page: PageSize): IndexedWord[] {
  return placeWords(words, { x: 0, y: 0, ...page }).map(word => ({ ...word, source: 'ink' as const }));
}

/**
 * PDF text: the editor fits the PDF page into the note page, centered, keeping
 * its aspect ratio (MobileInkBackgroundView on iOS, PdfLoader on Android).
 */
export function pdfWordsToPage(pdf: NativePdfPage, page: PageSize): IndexedWord[] {
  const scale = Math.min(page.width / pdf.width, page.height / pdf.height);
  const width = pdf.width * scale;
  const height = pdf.height * scale;
  const fitted = { x: (page.width - width) / 2, y: (page.height - height) / 2, width, height };
  return placeWords(pdf.words, fitted).map(word => ({ ...word, source: 'pdf' as const }));
}

/**
 * Typed text: word boxes are relative to the text box. Words stay with the
 * page that owns the box even where a tall box runs onto the next page.
 */
export function textBoxWordsToPage(words: NativeWord[], box: { id: string; x: number; y: number }): IndexedWord[] {
  return words.map(word => ({
    text: word.text,
    x: box.x + word.x,
    y: box.y + word.y,
    width: word.width,
    height: word.height,
    source: 'text' as const,
    group: box.id,
  }));
}

interface Line {
  top: number;
  bottom: number;
  words: NativeWord[];
}

/**
 * Joins recognized words into plain text in reading order: words whose
 * vertical extents mostly overlap form a line, read left to right.
 */
export function wordsToText(words: NativeWord[]): string {
  const lines: Line[] = [];
  for (const word of [...words].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2))) {
    const center = word.y + word.height / 2;
    const line = lines.find(candidate => center >= candidate.top && center <= candidate.bottom);
    if (line) {
      line.words.push(word);
      line.top = Math.min(line.top, word.y);
      line.bottom = Math.max(line.bottom, word.y + word.height);
    } else {
      lines.push({ top: word.y, bottom: word.y + word.height, words: [word] });
    }
  }
  return lines
    .sort((a, b) => a.top - b.top)
    .map(line => joinWords(line.words.sort((a, b) => a.x - b.x).map(word => word.text)))
    .join('\n');
}
