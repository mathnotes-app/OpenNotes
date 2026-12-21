import type { NotebookPage } from '@mathnotes/mobile-ink';
import { payloadContentBottom } from './strokePayloadBounds.ts';

/**
 * Changing a note's paper keeps every page's content at the same place on
 * its page: pages are stored page-local, so a taller page only adds space at
 * the bottom. A shorter page cannot hold content below its new bottom edge.
 * That content is never cut off: it continues into the next page's area (the
 * ink there is then owned by the next page), and when the last page
 * overflows a blank page is added to hold it. The editor asks before doing
 * this and names the pages involved.
 */
export interface PageResizePlan {
  /** Zero-based indexes of pages with content below the new bottom edge. */
  overflowPages: number[];
  /** Whether a blank page must be appended so the last page's overflow stays visible. */
  appendPage: boolean;
}

type ResizablePage = Pick<NotebookPage, 'data' | 'textBoxes' | 'insertedElements'>;

/** Half a layout unit of slack: ink drawn right at the old edge is not reported. */
const EDGE_TOLERANCE = 0.5;

function overlayBottom(page: ResizablePage): number {
  let bottom = 0;
  for (const box of page.textBoxes ?? []) {
    bottom = Math.max(bottom, (box.y ?? 0) + (box.height ?? 100));
  }
  for (const element of page.insertedElements ?? []) {
    bottom = Math.max(bottom, (element.y ?? 0) + (element.height ?? 240));
  }
  return bottom;
}

/** Lowest content edge of a page in layout units (ink is stored in device pixels). */
export function pageContentBottom(page: ResizablePage, density: number): number {
  const inkPixels = payloadContentBottom(page.data);
  const ink = inkPixels === null ? 0 : inkPixels / density;
  return Math.max(ink, overlayBottom(page));
}

export function planPageResize(pages: readonly ResizablePage[], newPageHeight: number, density: number): PageResizePlan {
  if (!(density > 0)) throw new Error('Display density must be positive');
  const overflowPages = pages.flatMap((page, index) =>
    pageContentBottom(page, density) > newPageHeight + EDGE_TOLERANCE ? [index] : []);
  return {
    overflowPages,
    appendPage: overflowPages.includes(pages.length - 1),
  };
}

/** One-based page numbers for the warning, e.g. "1, 3, 5". */
export function pageNumberList(indexes: readonly number[]): string {
  return indexes.map(index => String(index + 1)).join(', ');
}
