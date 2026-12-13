// Pure: loaded by `node --test`, so only type imports from Mobile Ink.
import type { NotebookPage, SerializedNotebookData } from '@mathnotes/mobile-ink';

const BLANK_PAGE_PAYLOAD = '{"pages":{}}';

function blankPage(): NotebookPage {
  return {
    id: `page-1-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Page 1',
    data: BLANK_PAGE_PAYLOAD,
    rotation: 0,
  };
}

/**
 * Pins every page of a PDF note to its background before pages move.
 *
 * The canvas falls back to a page's position when `pdfPageNumber` is
 * missing, so once pages shift, positional fallbacks would show the wrong
 * PDF page. PDF pages get their number; pages added after import (no PDF
 * page) are marked plain so no PDF page ever appears behind them.
 */
function pinPdfBackgrounds(pages: NotebookPage[]): NotebookPage[] {
  return pages.map((page, i) => {
    if (typeof page.pdfPageNumber === 'number' && page.pdfPageNumber > 0) return page;
    if (page.pageType === 'pdf') return { ...page, pdfPageNumber: i + 1 };
    return page.pageType ? page : { ...page, pageType: 'plain' };
  });
}

/**
 * Returns the notebook without the page at `index`. Removing the only page
 * leaves one blank page: a notebook never has none.
 */
export function removeNotebookPage(
  data: SerializedNotebookData,
  index: number,
  isPdfNote: boolean,
): SerializedNotebookData {
  if (!Number.isInteger(index) || index < 0 || index >= data.pages.length) {
    throw new RangeError(`No page at index ${index}`);
  }
  const pinned = isPdfNote ? pinPdfBackgrounds(data.pages) : data.pages;
  const remaining = pinned.filter((_, i) => i !== index)
    .map((page, i) => /^Page \d+$/.test(page.title ?? '') ? { ...page, title: `Page ${i + 1}` } : page);
  return { ...data, pages: remaining.length > 0 ? remaining : [blankPage()] };
}
