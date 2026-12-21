// Pure mapping from an Apple Pencil gesture to an editor command. No React
// Native imports, so the dispatch table is unit tested under plain Node.
import { nextPreset, type HighlighterTip, type PenPreset } from '../toolbar/penPresets.ts';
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
/**
 * Gestures with their own action setting. longSqueeze is Apple Pencil Pro
 * held past LONG_SQUEEZE_MS; stylusButton is the Android stylus side button
 * (S Pen and others reporting MotionEvent.BUTTON_STYLUS_PRIMARY).
 */
export const PENCIL_GESTURES = ['tap', 'squeeze', 'longSqueeze', 'stylusButton'] as const;
export type PencilGesture = (typeof PENCIL_GESTURES)[number];
/** How long a squeeze is held before it counts as a long squeeze (matches the native timer). */
export const LONG_SQUEEZE_MS = 500;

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

export type PencilSettings = Record<PencilGesture, PencilAction>;

/**
 * Long squeeze and the stylus button do nothing until chosen: a long squeeze
 * then keeps acting as a plain squeeze, and the S Pen button keeps opening
 * Samsung's Air Command without the app also reacting.
 */
export const DEFAULT_PENCIL_SETTINGS: PencilSettings = { tap: 'system', squeeze: 'system', longSqueeze: 'none', stylusButton: 'none' };

/** Actions offered for a gesture. Android has no system Pencil preference, so no "System setting". */
export function actionsForGesture(gesture: PencilGesture): readonly PencilAction[] {
  return gesture === 'stylusButton' ? PENCIL_ACTIONS.filter(action => action !== 'system') : PENCIL_ACTIONS;
}

export function isPencilAction(value: unknown): value is PencilAction {
  return typeof value === 'string' && (PENCIL_ACTIONS as readonly string[]).includes(value);
}

export function parsePencilSettings(raw: string | null): PencilSettings {
  if (!raw) return DEFAULT_PENCIL_SETTINGS;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return DEFAULT_PENCIL_SETTINGS;
    const stored = value as Partial<Record<PencilGesture, unknown>>;
    const out = { ...DEFAULT_PENCIL_SETTINGS };
    for (const gesture of PENCIL_GESTURES) {
      const action = stored[gesture];
      if (isPencilAction(action) && actionsForGesture(gesture).includes(action)) out[gesture] = action;
    }
    return out;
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

/** A gesture as the native modules report it. */
export interface PencilGestureEvent {
  kind: PencilGesture;
  /** For a squeeze release: whether it was held long enough to have fired longSqueeze. */
  heldPastLongSqueeze?: boolean;
}

/**
 * Which setting a native event acts on. With a long-squeeze action chosen,
 * holding fires it once at the threshold and the release does nothing; a
 * quick squeeze still fires on release. With none chosen, every squeeze acts
 * on release as before, however long it was held.
 */
export function gestureForEvent(event: PencilGestureEvent, settings: PencilSettings): PencilGesture | null {
  const longSqueezeEnabled = settings.longSqueeze !== 'none';
  switch (event.kind) {
    case 'tap':
      return 'tap';
    case 'stylusButton':
      return 'stylusButton';
    case 'longSqueeze':
      return longSqueezeEnabled ? 'longSqueeze' : null;
    case 'squeeze':
      return longSqueezeEnabled && event.heldPastLongSqueeze ? null : 'squeeze';
  }
}

export interface PencilToolContext {
  /** Current tool, color, width and highlighter tip. */
  current: { toolType: SupportedTool; color: string; width: number; tip?: HighlighterTip };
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

/**
 * The tool to return to after an eraser stroke when "Switch back after
 * erasing" is on: the drawing tool used last, which brings back its color,
 * width and tip because those are kept per tool.
 */
export function eraserReturnTool(lastDrawingTool: SupportedTool): SupportedTool {
  return lastDrawingTool === 'eraser' ? 'pen' : lastDrawingTool;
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
