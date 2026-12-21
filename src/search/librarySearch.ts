/**
 * Library-wide search over note titles and indexed content. Pure: loads under
 * `node --test`.
 */
import { foldText } from './normalize.ts';
import { findInPage, snippetFor, type PreparedPage, type Snippet } from './match.ts';

export interface SearchableNote {
  id: string;
  title: string;
  /** Prepared pages in document order, or null before the note is indexed. */
  pages: PreparedPage[] | null;
}

export interface PageResult {
  pageIndex: number;
  pageId: string;
  hitCount: number;
  snippet: Snippet;
}

export interface NoteResult {
  noteId: string;
  title: string;
  titleMatches: boolean;
  /** Every page with a hit, in page order. */
  pages: PageResult[];
  totalHits: number;
}

export function titleMatches(title: string, query: string[]): boolean {
  if (!query.length) return false;
  const folded = foldText(title);
  return query.every(token => folded.includes(token));
}

export function searchNote(note: SearchableNote, query: string[]): NoteResult | null {
  const pages: PageResult[] = [];
  let totalHits = 0;
  (note.pages ?? []).forEach((page, pageIndex) => {
    const hits = findInPage(page, pageIndex, query);
    if (!hits.length) return;
    totalHits += hits.length;
    pages.push({ pageIndex, pageId: page.pageId, hitCount: hits.length, snippet: snippetFor(page, hits[0]) });
  });
  const titleHit = titleMatches(note.title, query);
  if (!titleHit && !pages.length) return null;
  return { noteId: note.id, title: note.title, titleMatches: titleHit, pages, totalHits };
}

/**
 * Ranks results: title matches first, then notes with more hits, then newer
 * notes. `recency` gives each note's position in the library, newest first.
 */
export function rankResults(results: NoteResult[], recency: Map<string, number>): NoteResult[] {
  const position = (result: NoteResult) => recency.get(result.noteId) ?? Number.MAX_SAFE_INTEGER;
  return [...results].sort((a, b) => Number(b.titleMatches) - Number(a.titleMatches) ||
    b.totalHits - a.totalHits || position(a) - position(b));
}

/** Replaces the results of the notes in `updates` (null: no longer matches) and re-ranks. */
export function mergeResults(
  results: NoteResult[], updates: Map<string, NoteResult | null>, recency: Map<string, number>,
): NoteResult[] {
  const merged = results.filter(result => !updates.has(result.noteId));
  updates.forEach(result => { if (result) merged.push(result); });
  return rankResults(merged, recency);
}
