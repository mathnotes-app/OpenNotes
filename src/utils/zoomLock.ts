import { PAGE_LAYOUT_WIDTH } from './pageSize.ts';

/**
 * Locked zoom, per note and per device. The lock is stored as a ratio of the
 * fit-to-width scale, so a note locked at "a bit larger than fit" stays that
 * way after a rotation or in split view.
 */
export const ZOOM_LOCK_KEY = '@opennotes:zoomLock:v1';
export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 5;
const MAX_ENTRIES = 2000;

export type ZoomLocks = Readonly<Record<string, number>>;

function isRatio(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 100;
}

export function parseZoomLocks(raw: string | null): ZoomLocks {
  if (!raw) return {};
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return {}; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [noteId, ratio] of Object.entries(value as Record<string, unknown>)) {
    if (noteId && isRatio(ratio)) out[noteId] = ratio;
  }
  return out;
}

/** The ratio to store when locking at `scale` while fit-to-width is `fitScale`. */
export function lockRatio(scale: number, fitScale: number): number {
  if (!(scale > 0) || !(fitScale > 0) || !Number.isFinite(scale) || !Number.isFinite(fitScale)) {
    throw new Error('Zoom lock needs a positive scale');
  }
  return clampScale(scale) / fitScale;
}

function clampScale(scale: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

/**
 * The editor's fit scale for a pane width. Mirrors the engine's
 * resolveFitScale with fitPageToWidth on: a pane wider than the page fits the
 * page width, a narrower one fits at 1.
 */
export function fitScaleForWidth(paneWidth: number): number {
  return paneWidth > PAGE_LAYOUT_WIDTH ? Math.min(MAX_ZOOM, paneWidth / PAGE_LAYOUT_WIDTH) : 1;
}

/** The scale a locked note shows at, for the current fit-to-width scale. */
export function lockedScale(ratio: number, fitScale: number): number {
  return clampScale(ratio * (fitScale > 0 && Number.isFinite(fitScale) ? fitScale : 1));
}

/** Locks or unlocks one note, keeping the stored map bounded (oldest entries go first). */
export function withZoomLock(locks: ZoomLocks, noteId: string, ratio: number | null): ZoomLocks {
  const { [noteId]: _previous, ...rest } = locks;
  if (ratio === null) return rest;
  const entries = Object.entries(rest);
  const kept = entries.slice(Math.max(0, entries.length - (MAX_ENTRIES - 1)));
  return { ...Object.fromEntries(kept), [noteId]: ratio };
}

/** "135%" style label of a scale relative to fit-to-width. */
export function zoomPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}
