import type { InkPageDirection, InkSmoothingLevel } from '@mathnotes/mobile-ink';

export const SMOOTHING_LEVELS: readonly InkSmoothingLevel[] = ['off', 'low', 'medium', 'high'];
export const PAGE_DIRECTIONS: readonly InkPageDirection[] = ['vertical', 'horizontal'];

// 'low' is the engine's historical smoothing, so existing installs draw exactly as before.
export const DEFAULT_SMOOTHING: InkSmoothingLevel = 'low';
export const DEFAULT_PAGE_DIRECTION: InkPageDirection = 'vertical';

export const isSmoothingLevel = (value: unknown): value is InkSmoothingLevel =>
  SMOOTHING_LEVELS.some(level => level === value);
export const isPageDirection = (value: unknown): value is InkPageDirection =>
  PAGE_DIRECTIONS.some(direction => direction === value);
