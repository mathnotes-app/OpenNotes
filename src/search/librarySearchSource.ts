import type { NoteMetadata } from '../types/note';
import { queryTokens } from './normalize';
import { prepareIndex, type PreparedPage } from './match';
import { rankResults, searchNote, type NoteResult } from './librarySearch';
import { loadIndex } from './indexStore';
import { subscribeToIndexUpdates } from './indexScheduler';
import type { NoteSearchIndex } from './indexModel';

/**
 * Prepared indexes kept in memory for fast repeated queries, bounded by word
 * count; past the budget, notes are read from disk for each query instead.
 */
const WORD_BUDGET = 200_000;
const cache = new Map<string, { pages: PreparedPage[]; words: number }>();
let cachedWords = 0;

function wordCount(pages: PreparedPage[]): number {
  return pages.reduce((sum, page) => sum + page.words.length, 0);
}

function remember(noteId: string, pages: PreparedPage[]) {
  forget(noteId);
  const words = wordCount(pages);
  if (words > WORD_BUDGET) return;
  // Least recently used first: Map keeps insertion order.
  while (cachedWords + words > WORD_BUDGET && cache.size) {
    const [oldest] = cache.keys();
    forget(oldest);
  }
  cache.set(noteId, { pages, words });
  cachedWords += words;
}

function forget(noteId: string) {
  const entry = cache.get(noteId);
  if (!entry) return;
  cache.delete(noteId);
  cachedWords -= entry.words;
}

subscribeToIndexUpdates((index: NoteSearchIndex) => remember(index.noteId, prepareIndex(index)));

async function preparedPages(noteId: string): Promise<PreparedPage[] | null> {
  const entry = cache.get(noteId);
  if (entry) {
    cache.delete(noteId);
    cache.set(noteId, entry);
    return entry.pages;
  }
  const index = await loadIndex(noteId);
  if (!index) return null;
  const pages = prepareIndex(index);
  remember(noteId, pages);
  return pages;
}

export interface LibrarySearchProgress {
  results: NoteResult[];
  /** False until every note has been searched. */
  complete: boolean;
}

const yieldToUi = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/** Each note's position in the library, newest first. */
export function recencyOf(notes: NoteMetadata[]): Map<string, number> {
  const ordered = [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return new Map(ordered.map((note, position) => [note.id, position]));
}

async function searchOne(note: NoteMetadata, tokens: string[]): Promise<NoteResult | null> {
  let pages: PreparedPage[] | null = null;
  try {
    pages = await preparedPages(note.id);
  } catch (error) {
    // An unreadable index is rebuilt by the indexer; the title still matches.
    if (__DEV__) console.warn('[search] index load failed', note.id, error);
  }
  return searchNote({ id: note.id, title: note.title, pages }, tokens);
}

/** Searches only the given notes again, after their indexes changed. */
export async function searchNotesAgain(notes: NoteMetadata[], query: string): Promise<Map<string, NoteResult | null>> {
  const tokens = queryTokens(query);
  const updates = new Map<string, NoteResult | null>();
  for (const note of notes) updates.set(note.id, tokens.length ? await searchOne(note, tokens) : null);
  return updates;
}

/**
 * Searches titles and content of every note, reporting results as they are
 * found. Stops quietly once `isCancelled` turns true (a newer query).
 */
export async function searchAllNotes(
  notes: NoteMetadata[],
  query: string,
  onProgress: (progress: LibrarySearchProgress) => void,
  isCancelled: () => boolean,
): Promise<void> {
  const tokens = queryTokens(query);
  if (!tokens.length) {
    onProgress({ results: [], complete: true });
    return;
  }
  const recency = recencyOf(notes);
  const ordered = [...notes].sort((a, b) => recency.get(a.id)! - recency.get(b.id)!);
  const found: NoteResult[] = [];
  for (let position = 0; position < ordered.length; position++) {
    const result = await searchOne(ordered[position], tokens);
    if (isCancelled()) return;
    if (result) found.push(result);
    if (position % 8 === 7) {
      onProgress({ results: rankResults(found, recency), complete: false });
      await yieldToUi();
      if (isCancelled()) return;
    }
  }
  onProgress({ results: rankResults(found, recency), complete: true });
}
