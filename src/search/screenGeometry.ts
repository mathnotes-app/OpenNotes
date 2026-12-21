/**
 * Projects document geometry onto the screen through the editor's zoomable
 * viewport, which scales about the container's center. Pure: loads under
 * `node --test`.
 */

export interface ViewportTransform {
  scale: number;
  translateX: number;
  translateY: number;
  containerWidth: number;
  containerHeight: number;
}

export interface DocumentLayout {
  pageWidth: number;
  pageHeight: number;
  contentPadding: number;
}

/** A lasso selection on its page; bounds are page-relative points. */
export interface PageSelection {
  count: number;
  pageIndex: number;
  bounds: { x: number; y: number; width: number; height: number };
}

/**
 * The canvas's selection event as a selection on a page, or null when the
 * selection cleared, its page is unknown, or its bounds are unusable.
 */
export function pageSelection(
  pageIds: string[], pageId: string, count: number,
  bounds: { x: number; y: number; width: number; height: number } | null,
): PageSelection | null {
  const pageIndex = pageIds.indexOf(pageId);
  if (!(count > 0) || pageIndex < 0 || !bounds) return null;
  const { x, y, width, height } = bounds;
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  return { count, pageIndex, bounds: { x, y, width, height } };
}

/**
 * Whether two selections are the same one. The canvas re-sends its selection
 * (after layout, engine restores and exports), which must not read as a new
 * selection: that would reset the action bar while a copy is reporting.
 */
export function sameSelection(a: PageSelection | null, b: PageSelection | null): boolean {
  if (a === null || b === null) return a === b;
  return a.count === b.count && a.pageIndex === b.pageIndex && a.bounds.x === b.bounds.x
    && a.bounds.y === b.bounds.y && a.bounds.width === b.bounds.width && a.bounds.height === b.bounds.height;
}

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A page-relative rectangle in the viewport container's coordinates. */
export function pageRectToScreen(
  rect: { x: number; y: number; width: number; height: number },
  pageIndex: number,
  layout: DocumentLayout,
  transform: ViewportTransform,
): ScreenRect {
  const { scale, translateX, translateY, containerWidth, containerHeight } = transform;
  const contentX = (containerWidth - layout.pageWidth) / 2 + rect.x;
  const contentY = layout.contentPadding + pageIndex * layout.pageHeight + rect.y;
  return {
    left: containerWidth / 2 + translateX + scale * (contentX - containerWidth / 2),
    top: containerHeight / 2 + translateY + scale * (contentY - containerHeight / 2),
    width: rect.width * scale,
    height: rect.height * scale,
  };
}

/**
 * Places an action bar of the given size above the selection, or below it
 * when there is no room above, kept inside the container with a margin.
 * Returns null when the selection is entirely off screen.
 */
export function actionBarPosition(
  selection: ScreenRect,
  bar: { width: number; height: number },
  container: { width: number; height: number },
  gap = 10,
  margin = 8,
): { left: number; top: number } | null {
  const bottom = selection.top + selection.height;
  if (bottom < 0 || selection.top > container.height ||
      selection.left + selection.width < 0 || selection.left > container.width) return null;
  const centered = selection.left + selection.width / 2 - bar.width / 2;
  const left = Math.min(Math.max(margin, centered), Math.max(margin, container.width - bar.width - margin));
  const above = selection.top - gap - bar.height;
  const below = bottom + gap;
  const top = above >= margin ? above
    : below + bar.height <= container.height - margin ? below
      : Math.max(margin, Math.min(container.height - bar.height - margin, selection.top + margin));
  return { left, top };
}
