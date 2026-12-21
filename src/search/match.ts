/**
 * Phrase matching over a note's search index. Pure: loads under `node --test`.
 *
 * A query matches consecutive tokens from one source on one page (one text
 * box for typed text). Typed and PDF text must match exactly after folding;
 * handwriting tolerates recognition errors with a small edit distance. The
 * last query token may also match a longer word's prefix, so results appear
 * while the user is still typing.
 */
import { joinWords, tokenize } from './normalize.ts';
import type { IndexedWord, NoteSearchIndex, WordSource } from './indexModel.ts';

export interface PageToken {
  text: string;
  word: number;
  /** The token's span as a fraction of its word's text. */
  startFraction: number;
  endFraction: number;
}

export interface PreparedPage {
  pageId: string;
  words: IndexedWord[];
  tokens: PageToken[];
}

export interface HighlightBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SearchHit {
  pageId: string;
  pageIndex: number;
  source: WordSource;
  /** Indexes into the page's words, in order. */
  wordIndexes: number[];
  boxes: HighlightBox[];
}

export interface Snippet {
  before: string;
  match: string;
  after: string;
}

/**
 * Pages keep their word arrays while their content is unchanged, so each
 * page is tokenized once however often its note's index is republished.
 */
const preparedByWords = new WeakMap<IndexedWord[], PreparedPage>();

/** Tokenizes every word once; reuse the result for repeated queries. */
export function preparePage(pageId: string, words: IndexedWord[]): PreparedPage {
  const cached = preparedByWords.get(words);
  if (cached?.pageId === pageId) return cached;
  const tokens: PageToken[] = [];
  words.forEach((word, index) => {
    const length = Math.max(1, word.text.length);
    for (const token of tokenize(word.text)) {
      tokens.push({ text: token.text, word: index, startFraction: token.start / length, endFraction: token.end / length });
    }
  });
  const prepared = { pageId, words, tokens };
  preparedByWords.set(words, prepared);
  return prepared;
}

export function prepareIndex(index: NoteSearchIndex): PreparedPage[] {
  return index.pages.map(page => preparePage(page.pageId, page.words));
}

/** Edits a handwriting token may differ by, for a query token of this length. */
export function allowedEdits(length: number): number {
  if (length >= 8) return 2;
  if (length >= 4) return 1;
  return 0;
}

/** Levenshtein distance, giving up once it exceeds `limit`. */
export function editDistanceWithin(a: string, b: string, limit: number): boolean {
  if (Math.abs(a.length - b.length) > limit) return false;
  if (limit === 0) return a === b;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMinimum = i;
    for (let j = 1; j <= b.length; j++) {
      const value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      current.push(value);
      rowMinimum = Math.min(rowMinimum, value);
    }
    if (rowMinimum > limit) return false;
    previous = current;
  }
  return previous[b.length] <= limit;
}

export function tokenMatches(candidate: string, query: string, isLast: boolean, source: WordSource): boolean {
  if (candidate === query) return true;
  if (isLast && candidate.startsWith(query)) return true;
  if (source !== 'ink') return false;
  const edits = allowedEdits(query.length);
  if (edits === 0) return false;
  if (editDistanceWithin(candidate, query, edits)) return true;
  // A prefix of handwriting while typing: compare against the same length.
  return isLast && candidate.length > query.length && editDistanceWithin(candidate.slice(0, query.length), query, edits);
}

/** Words from one source and, for typed text, one text box. */
function sameRun(a: IndexedWord, b: IndexedWord): boolean {
  return a.source === b.source && a.group === b.group;
}

function tokenBox(word: IndexedWord, token: PageToken): HighlightBox {
  // Recognizers give word boxes; a token inside a longer word (CJK text,
  // trailing punctuation) is located proportionally along it.
  return {
    x: word.x + word.width * token.startFraction,
    y: word.y,
    width: Math.max(1, word.width * (token.endFraction - token.startFraction)),
    height: word.height,
  };
}

/** Every occurrence of the query tokens on one page, in reading order. */
export function findInPage(page: PreparedPage, pageIndex: number, query: string[]): SearchHit[] {
  if (!query.length) return [];
  const hits: SearchHit[] = [];
  const { tokens } = page;
  for (let start = 0; start + query.length <= tokens.length; start++) {
    const first = tokens[start];
    const source = page.words[first.word].source;
    let matched = true;
    for (let offset = 0; offset < query.length; offset++) {
      const token = tokens[start + offset];
      if ((offset > 0 && !sameRun(page.words[first.word], page.words[token.word])) ||
          !tokenMatches(token.text, query[offset], offset === query.length - 1, source)) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;
    const span = tokens.slice(start, start + query.length);
    const wordIndexes = [...new Set(span.map(token => token.word))];
    hits.push({ pageId: page.pageId, pageIndex, source, wordIndexes,
      boxes: span.map(token => tokenBox(page.words[token.word], token)) });
  }
  return hits.sort((a, b) => a.boxes[0].y - b.boxes[0].y || a.boxes[0].x - b.boxes[0].x);
}

/** Every hit in the note, page by page, in reading order. */
export function findInNote(pages: PreparedPage[], pageOrder: string[], query: string[]): SearchHit[] {
  const byId = new Map(pages.map(page => [page.pageId, page]));
  return pageOrder.flatMap((pageId, pageIndex) => {
    const page = byId.get(pageId);
    return page ? findInPage(page, pageIndex, query) : [];
  });
}

/** Words around a hit from the same source, with the matched words separate. */
export function snippetFor(page: PreparedPage, hit: SearchHit, context = 6): Snippet {
  const first = hit.wordIndexes[0];
  const last = hit.wordIndexes[hit.wordIndexes.length - 1];
  const related = (index: number) => sameRun(page.words[index], page.words[first]);
  const before: string[] = [];
  for (let index = first - 1; index >= 0 && before.length < context && related(index); index--) {
    before.unshift(page.words[index].text);
  }
  const after: string[] = [];
  for (let index = last + 1; index < page.words.length && after.length < context && related(index); index++) {
    after.push(page.words[index].text);
  }
  return {
    before: joinWords(before),
    match: joinWords(hit.wordIndexes.map(index => page.words[index].text)),
    after: joinWords(after),
  };
}
