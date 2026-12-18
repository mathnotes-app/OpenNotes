// Pure mapping from an Apple Pencil gesture to an editor command. No React
// Native imports, so the dispatch table is unit tested under plain Node.
import { nextPreset, type PenPreset } from '../toolbar/penPresets.ts';
import type { SupportedTool } from '../utils/toolPalette';

export const PENCIL_ACTIONS = [
  'system',
  'toggleEraser',
  'previousTool',
  'toggleLasso',
  'cyclePresets',
  'colorPicker',
  'toggleRecording',
  'undo',
  'none',
] as const;
export type PencilAction = (typeof PENCIL_ACTIONS)[number];
export type ResolvedPencilAction = Exclude<PencilAction, 'system'>;
export type PencilGesture = 'tap' | 'squeeze';

/** UIPencilPreferredAction as reported by the native module. */
export type SystemPencilAction =
  | 'ignore'
  | 'switchEraser'
  | 'switchPrevious'
  | 'showColorPalette'
  | 'showInkAttributes'
  | 'showContextualPalette'
  | 'runSystemShortcut'
  | 'unknown';

export interface PencilSettings {
  tap: PencilAction;
  squeeze: PencilAction;
}

export const DEFAULT_PENCIL_SETTINGS: PencilSettings = { tap: 'system', squeeze: 'system' };

export function isPencilAction(value: unknown): value is PencilAction {
  return typeof value === 'string' && (PENCIL_ACTIONS as readonly string[]).includes(value);
}

export function parsePencilSettings(raw: string | null): PencilSettings {
  if (!raw) return DEFAULT_PENCIL_SETTINGS;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return DEFAULT_PENCIL_SETTINGS;
    const stored = value as Partial<Record<keyof PencilSettings, unknown>>;
    return {
      tap: isPencilAction(stored.tap) ? stored.tap : DEFAULT_PENCIL_SETTINGS.tap,
      squeeze: isPencilAction(stored.squeeze) ? stored.squeeze : DEFAULT_PENCIL_SETTINGS.squeeze,
    };
  } catch {
    return DEFAULT_PENCIL_SETTINGS;
  }
}

/**
 * Maps the user's system-wide Pencil preference (Settings > Apple Pencil) to
 * the matching editor action. A system shortcut is run by iOS itself, so the
 * app must not also act on it.
 */
export function actionForSystemPreference(preferred: SystemPencilAction): ResolvedPencilAction {
  switch (preferred) {
    case 'switchEraser':
      return 'toggleEraser';
    case 'switchPrevious':
      return 'previousTool';
    case 'showColorPalette':
    case 'showInkAttributes':
    case 'showContextualPalette':
      return 'colorPicker';
    case 'ignore':
    case 'runSystemShortcut':
    case 'unknown':
      return 'none';
  }
}

export function resolvePencilAction(configured: PencilAction, preferred: SystemPencilAction): ResolvedPencilAction {
  return configured === 'system' ? actionForSystemPreference(preferred) : configured;
}

export interface PencilToolContext {
  /** Current tool, color and width. */
  current: { toolType: SupportedTool; color: string; width: number };
  /** Tool that was active before the current one, if any. */
  previousTool: SupportedTool | null;
  /** Most recent drawing tool (pen, highlighter, crayon or calligraphy). */
  lastDrawingTool: SupportedTool;
  presets: readonly PenPreset[];
  /** Whether a tool's settings include a color. */
  supportsColor: (toolType: SupportedTool) => boolean;
}

export type PencilCommand =
  | { kind: 'selectTool'; tool: SupportedTool }
  | { kind: 'applyPreset'; preset: PenPreset }
  | { kind: 'openColorPicker'; tool: SupportedTool }
  | { kind: 'toggleRecording' }
  | { kind: 'undo' }
  | { kind: 'none' };

function returnTarget(ctx: PencilToolContext, leaving: SupportedTool): SupportedTool {
  return ctx.previousTool && ctx.previousTool !== leaving ? ctx.previousTool : ctx.lastDrawingTool;
}

export function commandForAction(action: ResolvedPencilAction, ctx: PencilToolContext): PencilCommand {
  const active = ctx.current.toolType;
  switch (action) {
    case 'toggleEraser':
      return { kind: 'selectTool', tool: active === 'eraser' ? returnTarget(ctx, 'eraser') : 'eraser' };
    case 'toggleLasso':
      return { kind: 'selectTool', tool: active === 'select' ? returnTarget(ctx, 'select') : 'select' };
    case 'previousTool':
      return ctx.previousTool && ctx.previousTool !== active
        ? { kind: 'selectTool', tool: ctx.previousTool }
        : { kind: 'none' };
    case 'cyclePresets': {
      const preset = nextPreset(ctx.presets, ctx.current);
      return preset ? { kind: 'applyPreset', preset } : { kind: 'none' };
    }
    case 'colorPicker':
      return { kind: 'openColorPicker', tool: ctx.supportsColor(active) ? active : ctx.lastDrawingTool };
    case 'toggleRecording':
      return { kind: 'toggleRecording' };
    case 'undo':
      return { kind: 'undo' };
    case 'none':
      return { kind: 'none' };
  }
}
