import type { InkPageDirection, InkSmoothingLevel } from '@mathnotes/mobile-ink';

export const SMOOTHING_LEVELS: readonly InkSmoothingLevel[] = ['off', 'low', 'medium', 'high'];
export const PAGE_DIRECTIONS: readonly InkPageDirection[] = ['vertical', 'horizontal'];

// 'low' is the engine's historical smoothing, so existing installs draw exactly as before.
export const DEFAULT_SMOOTHING: InkSmoothingLevel = 'low';
export const DEFAULT_PAGE_DIRECTION: InkPageDirection = 'vertical';

function parseOneOf<T extends string>(options: readonly T[], value: unknown): T | null {
  return options.find(option => option === value) ?? null;
}

export const parseSmoothingLevel = (value: unknown) => parseOneOf(SMOOTHING_LEVELS, value);
export const parsePageDirection = (value: unknown) => parseOneOf(PAGE_DIRECTIONS, value);
