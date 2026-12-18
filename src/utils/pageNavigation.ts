/** Zero-based page index for a typed one-based page number, or null when invalid. */
export function parsePageNumber(value: string, pageCount: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const page = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(page) || page < 1 || page > pageCount) return null;
  return page - 1;
}

/** Zero-based page index under a scrubber position, clamped to the track. */
export function scrubPageIndex(x: number, trackWidth: number, pageCount: number): number {
  if (pageCount <= 1 || !(trackWidth > 0) || !Number.isFinite(x)) return 0;
  const fraction = Math.max(0, Math.min(1, x / trackWidth));
  return Math.round(fraction * (pageCount - 1));
}

/** Scrubber position for a page, the inverse of scrubPageIndex. */
export function scrubFraction(pageIndex: number, pageCount: number): number {
  if (pageCount <= 1) return 0;
  return Math.max(0, Math.min(1, pageIndex / (pageCount - 1)));
}
