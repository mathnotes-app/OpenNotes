import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { findInNote, preparePage, type PreparedPage, type SearchHit } from '../search/match';
import { queryTokens } from '../search/normalize';
import { loadIndex } from '../search/indexStore';
import { subscribeToIndexUpdates } from '../search/indexScheduler';
import type { NoteSearchIndex } from '../search/indexModel';

export interface NoteFindRequest {
  query: string;
  /** Start at the first hit on or after this page. */
  pageIndex: number | null;
}

export interface NoteFind {
  open: boolean;
  query: string;
  hits: SearchHit[];
  /** Index into hits, or -1 when there are none. */
  current: number;
  show: () => void;
  close: () => void;
  setQuery: (query: string) => void;
  next: () => void;
  previous: () => void;
}

function prepare(index: NoteSearchIndex, pdfOnly: boolean): PreparedPage[] {
  return index.pages.map(page => preparePage(page.pageId,
    pdfOnly ? page.words.filter(word => word.source === 'pdf') : page.words));
}

/**
 * Find in the open note. Uses the note's search index, which the indexer
 * keeps current a few seconds after each save. With annotations hidden only
 * the PDF's own text is searched, since ink and text boxes are not visible.
 */
export function useNoteFind(options: {
  noteId: string;
  pageOrder: string[];
  annotationsHidden: boolean;
  initial: NoteFindRequest | null;
  /** The page on screen: typing starts from the first hit on or after it. */
  currentPage: number;
  ready: boolean;
  onReveal: (hit: SearchHit) => void;
}): NoteFind {
  const { noteId, pageOrder, annotationsHidden, initial, currentPage, ready, onReveal } = options;
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const [open, setOpen] = useState(Boolean(initial?.query));
  const [query, setQueryState] = useState(initial?.query ?? '');
  const [index, setIndex] = useState<NoteSearchIndex | null>(null);
  const [current, setCurrent] = useState(-1);
  const pendingStart = useRef<number | null>(initial?.query ? initial.pageIndex ?? 0 : null);
  const revealRef = useRef(onReveal);
  revealRef.current = onReveal;

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    loadIndex(noteId).then(loaded => {
      if (!cancelled && loaded) setIndex(previous => previous ?? loaded);
    }).catch((error: unknown) => {
      if (__DEV__) console.warn('[search] could not load the note index', error);
    });
    const unsubscribe = subscribeToIndexUpdates(updated => {
      if (updated.noteId === noteId) setIndex(updated);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [noteId, open]);

  const prepared = useMemo(() => index ? prepare(index, annotationsHidden) : [], [index, annotationsHidden]);
  const hits = useMemo(() => open ? findInNote(prepared, pageOrder, queryTokens(query)) : [],
    [open, prepared, pageOrder, query]);

  // Keep the current hit in range as hits change; jump once for a request.
  useEffect(() => {
    if (!hits.length) {
      setCurrent(-1);
      return;
    }
    const start = pendingStart.current;
    if (start !== null && ready) {
      pendingStart.current = null;
      const first = hits.findIndex(hit => hit.pageIndex >= start);
      const target = first >= 0 ? first : 0;
      setCurrent(target);
      revealRef.current(hits[target]);
      return;
    }
    setCurrent(value => Math.min(Math.max(value, 0), hits.length - 1));
  }, [hits, ready]);

  const step = useCallback((delta: number) => {
    if (!hits.length) return;
    const target = ((current < 0 ? 0 : current + delta) % hits.length + hits.length) % hits.length;
    setCurrent(target);
    revealRef.current(hits[target]);
  }, [current, hits]);

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
    // A new query starts from the page on screen and shows the first hit there.
    pendingStart.current = currentPageRef.current;
  }, []);

  return {
    open,
    query,
    hits,
    current,
    show: useCallback(() => setOpen(true), []),
    close: useCallback(() => {
      setOpen(false);
      setQueryState('');
      setCurrent(-1);
    }, []),
    setQuery,
    next: useCallback(() => step(1), [step]),
    previous: useCallback(() => step(-1), [step]),
  };
}
