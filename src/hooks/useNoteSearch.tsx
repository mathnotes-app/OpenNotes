import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ContinuousDocumentCanvasRef, InkTextBox, NativeSelectionBounds, NotebookPage } from '@mathnotes/mobile-ink';
import { NoteFindBar } from '../components/search/NoteFindBar';
import { SearchHighlights } from '../components/search/SearchHighlights';
import { SelectionActionBar } from '../components/search/SelectionActionBar';
import { noteClosed, noteOpened } from '../search/indexScheduler';
import type { SearchHit } from '../search/match';
import { pageSelection, sameSelection, type DocumentLayout, type PageSelection } from '../search/screenGeometry';
import { useNoteFind, type NoteFindRequest } from './useNoteFind';
import { useSelectionCopy } from './useSelectionCopy';
import type { ViewportTransformStore } from './useViewportTransform';

/**
 * Everything search adds to an open note: indexing while it is open, the
 * find bar and its highlights, and the lasso selection's copy actions.
 */
export function useNoteSearch(options: {
  noteId: string;
  canvasRef: React.RefObject<ContinuousDocumentCanvasRef | null>;
  pages: NotebookPage[];
  readTextBoxes: () => InkTextBox[][];
  annotationsHidden: boolean;
  initialFind: NoteFindRequest | null;
  currentPage: number;
  ready: boolean;
  store: ViewportTransformStore;
  layout: DocumentLayout;
}) {
  const { noteId, canvasRef, pages, readTextBoxes, annotationsHidden, initialFind, currentPage, ready, store, layout } = options;
  const [selection, setSelection] = useState<PageSelection | null>(null);

  useEffect(() => {
    noteOpened(noteId);
    return () => noteClosed(noteId);
  }, [noteId]);

  const pageOrder = useMemo(() => pages.map(page => page.id), [pages]);
  const onSelectionChange = useCallback((pageId: string, count: number, bounds: NativeSelectionBounds | null) => {
    const next = pageSelection(pageOrder, pageId, count, bounds);
    setSelection(current => (sameSelection(current, next) ? current : next));
  }, [pageOrder]);
  const reveal = useCallback((hit: SearchHit) => {
    const box = hit.boxes[0];
    canvasRef.current?.revealPagePosition(hit.pageIndex, box ? box.y + box.height / 2 : 0, true);
  }, [canvasRef]);
  const find = useNoteFind({ noteId, pageOrder, annotationsHidden, initial: initialFind, currentPage, ready, onReveal: reveal });
  const copy = useSelectionCopy({ canvasRef, readTextBoxes, pageHeight: layout.pageHeight });

  const highlights = find.open && find.hits.length ? (
    <SearchHighlights hits={find.hits} current={find.current} pageHeight={layout.pageHeight} visiblePage={currentPage} />
  ) : null;

  const findBar = find.open ? <NoteFindBar find={find} annotationsHidden={annotationsHidden} /> : null;

  const paste = useCallback(() => canvasRef.current?.pasteSelection(), [canvasRef]);
  const remove = useCallback(() => canvasRef.current?.deleteSelection(), [canvasRef]);
  // Mounted only while something is selected: the bar follows every pan and
  // zoom frame, which is wasted work when there is nothing to follow.
  const selectionBar = annotationsHidden || !selection ? null : (
    <SelectionActionBar
      selection={selection}
      store={store}
      layout={layout}
      onCopy={copy.copyAsImage}
      onCopyText={copy.copyAsText}
      onPaste={paste}
      onDelete={remove}
    />
  );

  return {
    find,
    findBar,
    highlights,
    selectionBar,
    onSelectionChange,
  };
}
