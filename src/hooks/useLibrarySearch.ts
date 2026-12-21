import { useEffect, useRef, useState } from 'react';
import type { NoteMetadata } from '../types/note';
import { mergeResults, type NoteResult } from '../search/librarySearch';
import { recencyOf, searchAllNotes, searchNotesAgain } from '../search/librarySearchSource';
import { isIndexingBusy, subscribeToIndexingActivity, subscribeToIndexUpdates } from '../search/indexScheduler';

const QUERY_DEBOUNCE_MS = 150;
/** Bursts of page updates from the indexer are applied together. */
const REFRESH_INTERVAL_MS = 1000;

export interface LibrarySearchState {
  results: NoteResult[];
  searching: boolean;
  /** Some notes are still being indexed, so results may grow. */
  indexing: boolean;
}

/**
 * Searches every note for the query, keeping the previous results on screen
 * while a new query runs. When the indexer updates notes, only those notes
 * are searched again.
 */
export function useLibrarySearch(notes: NoteMetadata[], query: string): LibrarySearchState {
  const [results, setResults] = useState<NoteResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [indexing, setIndexing] = useState(isIndexingBusy);
  /** Resolves when the current full search finishes; refreshes wait for it. */
  const fullSearch = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => subscribeToIndexingActivity(setIndexing), []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    let cancelled = false;
    setSearching(true);
    let finish: () => void = () => undefined;
    fullSearch.current = new Promise<void>(resolve => { finish = resolve; });
    const timer = setTimeout(() => {
      searchAllNotes(notes, query, progress => {
        if (cancelled) return;
        setResults(progress.results);
        if (progress.complete) setSearching(false);
      }, () => cancelled).catch((error: unknown) => {
        if (cancelled) return;
        if (__DEV__) console.warn('[search] library search failed', error);
        setSearching(false);
      }).finally(finish);
    }, QUERY_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      finish();
    };
  }, [notes, query]);

  useEffect(() => {
    if (!query.trim()) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const changed = new Set<string>();
    const recency = recencyOf(notes);
    const byId = new Map(notes.map(note => [note.id, note]));

    const refresh = async () => {
      timer = null;
      // A search still in progress reads the new indexes itself for notes it
      // has not reached; re-searching after it ends covers the rest.
      await fullSearch.current;
      const due = [...changed].flatMap(noteId => byId.get(noteId) ?? []);
      changed.clear();
      if (cancelled || !due.length) return;
      const updates = await searchNotesAgain(due, query);
      if (!cancelled) setResults(current => mergeResults(current, updates, recency));
    };

    const unsubscribe = subscribeToIndexUpdates(index => {
      changed.add(index.noteId);
      if (timer) return;
      timer = setTimeout(() => {
        refresh().catch((error: unknown) => {
          if (__DEV__) console.warn('[search] library refresh failed', error);
        });
      }, REFRESH_INTERVAL_MS);
    });
    return () => {
      cancelled = true;
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [notes, query]);

  return { results, searching, indexing };
}
