/**
 * Built-in notebook covers. Each one is drawn in code from these colors, so a
 * note stores only the preset id: nothing to copy into backups or iCloud Drive.
 * Ids are persisted; never rename or reuse one.
 */
export type CoverPattern = 'plain' | 'band' | 'label' | 'stripes' | 'dots' | 'grid' | 'circle';

export interface CoverPreset {
  id: string;
  /** Cover color. */
  base: string;
  /** Darker strip along the binding. */
  spine: string;
  /** Color of the pattern. */
  accent: string;
  pattern: CoverPattern;
}

export const COVER_PRESETS: readonly CoverPreset[] = [
  { id: 'ink', base: '#1F2A44', spine: '#161E31', accent: '#E8E2D0', pattern: 'label' },
  { id: 'forest', base: '#2F5D50', spine: '#244A40', accent: '#D9B26F', pattern: 'band' },
  { id: 'clay', base: '#B85C38', spine: '#9A4B2D', accent: '#F2D7C9', pattern: 'dots' },
  { id: 'sand', base: '#E6D5B8', spine: '#D4C09C', accent: '#8C6E4B', pattern: 'band' },
  { id: 'sky', base: '#6FA8DC', spine: '#5A92C6', accent: '#DCEBFA', pattern: 'circle' },
  { id: 'blush', base: '#F2C6C2', spine: '#E3ADA8', accent: '#FFFFFF', pattern: 'stripes' },
  { id: 'graphite', base: '#3A3A3C', spine: '#2C2C2E', accent: '#5E5E62', pattern: 'grid' },
  { id: 'mustard', base: '#D8A31A', spine: '#BF8F12', accent: '#FFF6DD', pattern: 'label' },
  { id: 'plum', base: '#5B3A63', spine: '#4A2F51', accent: '#C7A6CF', pattern: 'dots' },
  { id: 'teal', base: '#1F7A8C', spine: '#19687A', accent: '#F4E9D8', pattern: 'band' },
  { id: 'paper', base: '#F4F1EA', spine: '#E4DFD3', accent: '#D8D0BF', pattern: 'grid' },
  { id: 'cherry', base: '#9E2A2B', spine: '#842223', accent: '#E09F3E', pattern: 'circle' },
];

const BY_ID = new Map(COVER_PRESETS.map(preset => [preset.id, preset]));

export function isCoverPresetId(value: unknown): value is string {
  return typeof value === 'string' && BY_ID.has(value);
}

/**
 * Ids worth keeping when loading a catalog. Unknown but well-formed ids are
 * kept so a cover picked in a newer version survives a rewrite by this one;
 * they render as the page preview.
 */
export function isStoredCoverId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(value);
}

/** The preset for an id, or null for a missing or unknown id (e.g. from a newer app version). */
export function coverPreset(id: string | null | undefined): CoverPreset | null {
  return (id && BY_ID.get(id)) || null;
}
