import type { InkPageDirection } from '@mathnotes/mobile-ink';

/**
 * Where a placed asset may go. Horizontal paging shows one page and masks
 * its neighbors, so an asset placed there must stay on that page; vertical
 * scrolling shows every page, so it must only stay on the document.
 */
export type AssetConfinement = 'page' | 'document';

export interface AssetArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface AssetRect {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
}

export function confinementForDirection(pageDirection: InkPageDirection): AssetConfinement {
  return pageDirection === 'horizontal' ? 'page' : 'document';
}

/** The page `page` (in notebook coordinates) or the whole document. */
export function assetArea(
  confinement: AssetConfinement, page: number, pageWidth: number, pageHeight: number, pageCount: number,
): AssetArea {
  if (!(pageWidth > 0) || !(pageHeight > 0) || !Number.isFinite(page)) throw new Error('Invalid page geometry');
  const count = Math.max(1, pageCount);
  if (confinement === 'document') return { left: 0, top: 0, right: pageWidth, bottom: count * pageHeight };
  const bounded = Math.max(0, Math.min(count - 1, Math.floor(page)));
  return { left: 0, top: bounded * pageHeight, right: pageWidth, bottom: (bounded + 1) * pageHeight };
}

/**
 * Moves a rect, rotated about its center, until its rotated bounds lie in
 * `area`; a rect whose bounds are larger than the area shrinks uniformly to
 * fit. Returns the rect's top-left and size in the area's coordinates.
 */
export function confineAssetRect(rect: AssetRect, area: AssetArea) {
  const values = [rect.x, rect.y, rect.width, rect.height, rect.rotation ?? 0];
  if (!values.every(Number.isFinite) || !(rect.width > 0) || !(rect.height > 0)) {
    throw new Error('Cannot place an asset with invalid geometry');
  }
  const angle = (rect.rotation ?? 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const halfX = (cos * rect.width + sin * rect.height) / 2;
  const halfY = (sin * rect.width + cos * rect.height) / 2;
  const scale = Math.min(1, (area.right - area.left) / (2 * halfX), (area.bottom - area.top) / (2 * halfY));
  const centerX = clamp(rect.x + rect.width / 2, area.left + halfX * scale, area.right - halfX * scale);
  const centerY = clamp(rect.y + rect.height / 2, area.top + halfY * scale, area.bottom - halfY * scale);
  const width = rect.width * scale;
  const height = rect.height * scale;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value));
}
