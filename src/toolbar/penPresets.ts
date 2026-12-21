// Pure pen preset list operations. No React Native imports, so the rules are
// unit tested under plain Node (scripts/penPresets.test.mjs).
import type { InkHighlighterTip } from '@mathnotes/mobile-ink';

export const PEN_PRESET_LIMIT = 8;
export const PEN_PRESET_NAME_MAX = 40;
export const PRESET_TOOLS = ['pen', 'highlighter', 'crayon', 'calligraphy'] as const;
export type PresetTool = (typeof PRESET_TOOLS)[number];
/** Highlighter nib: round (the original) or chisel. Kept as a local list so this file loads under plain Node. */
export const HIGHLIGHTER_TIPS = ['round', 'chisel'] as const satisfies readonly InkHighlighterTip[];
export type HighlighterTip = InkHighlighterTip;

export interface PenPreset {
  id: string;
  name: string;
  toolType: PresetTool;
  color: string;
  width: number;
  /** Highlighter presets only; missing means round, so presets saved earlier keep their look. */
  tip?: HighlighterTip;
  /** Pen only: ignore pressure and tilt. Missing means the usual pressure-sensitive pen. */
  evenWidth?: boolean;
}

/** The parts of the live tool state a preset captures and restores. */
export interface PresetToolState {
  toolType: string;
  color: string;
  width: number;
  tip?: HighlighterTip;
  /** Pen only: ignore pressure and tilt. Missing means the usual pressure-sensitive pen. */
  evenWidth?: boolean;
}

export function isHighlighterTip(value: unknown): value is HighlighterTip {
  return (HIGHLIGHTER_TIPS as readonly unknown[]).includes(value);
}

/** The tip a tool state draws with: highlighters default to round, other tools have none. */
export function effectiveTip(state: { toolType: string; tip?: unknown }): HighlighterTip | undefined {
  if (state.toolType !== 'highlighter') return undefined;
  return isHighlighterTip(state.tip) ? state.tip : 'round';
}

function tipField(toolType: string, tip: unknown): Pick<PenPreset, 'tip'> {
  return toolType === 'highlighter' && tip === 'chisel' ? { tip: 'chisel' } : {};
}

/** Whether a tool state draws even lines: only the pen can. */
export function drawsEvenWidth(state: { toolType: string; evenWidth?: unknown }): boolean {
  return state.toolType === 'pen' && state.evenWidth === true;
}

/** The optional settings a tool really has; anything else is left out. */
function ownSettings(state: { toolType: string; tip?: unknown; evenWidth?: unknown }): Pick<PenPreset, 'tip' | 'evenWidth'> {
  return { ...tipField(state.toolType, state.tip), ...(drawsEvenWidth(state) ? { evenWidth: true } : {}) };
}

export type PresetChange =
  | { ok: true; presets: PenPreset[] }
  | { ok: false; reason: 'full' | 'unsupportedTool' | 'duplicate' | 'invalidName' | 'notFound' };

const COLOR_PATTERN = /^(#[0-9a-f]{6}([0-9a-f]{2})?|rgba?\([0-9.,\s%]+\))$/i;
const MAX_WIDTH = 200;

export function isPresetTool(toolType: string): toolType is PresetTool {
  return (PRESET_TOOLS as readonly string[]).includes(toolType);
}

function validColor(color: unknown): color is string {
  return typeof color === 'string' && color.length <= 32 && COLOR_PATTERN.test(color.trim());
}

function validWidth(width: unknown): width is number {
  return typeof width === 'number' && Number.isFinite(width) && width > 0 && width <= MAX_WIDTH;
}

export function normalizePresetName(name: string): string | null {
  const collapsed = name.replace(/\s+/g, ' ').trim();
  if (!collapsed) return null;
  return Array.from(collapsed).slice(0, PEN_PRESET_NAME_MAX).join('');
}

export function addPreset(
  presets: readonly PenPreset[],
  state: PresetToolState,
  id: string,
  name: string,
): PresetChange {
  if (presets.length >= PEN_PRESET_LIMIT) return { ok: false, reason: 'full' };
  if (!isPresetTool(state.toolType) || !validColor(state.color) || !validWidth(state.width)) {
    return { ok: false, reason: 'unsupportedTool' };
  }
  if (presets.some((preset) => presetMatches(preset, state))) return { ok: false, reason: 'duplicate' };
  const normalized = normalizePresetName(name);
  if (!normalized) return { ok: false, reason: 'invalidName' };
  const preset: PenPreset = {
    id, name: normalized, toolType: state.toolType, color: state.color, width: state.width, ...ownSettings(state),
  };
  return { ok: true, presets: [...presets, preset] };
}

export function renamePreset(presets: readonly PenPreset[], id: string, name: string): PresetChange {
  const normalized = normalizePresetName(name);
  if (!normalized) return { ok: false, reason: 'invalidName' };
  if (!presets.some((preset) => preset.id === id)) return { ok: false, reason: 'notFound' };
  return { ok: true, presets: presets.map((preset) => (preset.id === id ? { ...preset, name: normalized } : preset)) };
}

export function deletePreset(presets: readonly PenPreset[], id: string): PresetChange {
  if (!presets.some((preset) => preset.id === id)) return { ok: false, reason: 'notFound' };
  return { ok: true, presets: presets.filter((preset) => preset.id !== id) };
}

/** Moves a preset one slot earlier (-1) or later (+1); the ends are a no-op. */
export function movePreset(presets: readonly PenPreset[], id: string, delta: -1 | 1): PresetChange {
  const from = presets.findIndex((preset) => preset.id === id);
  if (from < 0) return { ok: false, reason: 'notFound' };
  const to = from + delta;
  if (to < 0 || to >= presets.length) return { ok: true, presets: [...presets] };
  const next = [...presets];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return { ok: true, presets: next };
}

export function presetMatches(preset: PenPreset, state: PresetToolState): boolean {
  return (
    preset.toolType === state.toolType &&
    preset.width === state.width &&
    preset.color.toLowerCase() === state.color.toLowerCase() &&
    effectiveTip(preset) === effectiveTip(state) &&
    drawsEvenWidth(preset) === drawsEvenWidth(state)
  );
}

export function activePresetId(presets: readonly PenPreset[], state: PresetToolState): string | null {
  return presets.find((preset) => presetMatches(preset, state))?.id ?? null;
}

/** The preset after the one matching `state`, or the first when none matches. */
export function nextPreset(presets: readonly PenPreset[], state: PresetToolState): PenPreset | null {
  if (presets.length === 0) return null;
  const current = presets.findIndex((preset) => presetMatches(preset, state));
  return presets[(current + 1) % presets.length];
}

/** Default name: the tool label numbered by how many presets that tool already has. */
export function defaultPresetName(presets: readonly PenPreset[], toolType: PresetTool, toolLabel: string): string {
  const taken = new Set(presets.map((preset) => preset.name));
  let index = presets.filter((preset) => preset.toolType === toolType).length + 1;
  while (taken.has(`${toolLabel} ${index}`)) index += 1;
  return `${toolLabel} ${index}`;
}

/**
 * Reads stored presets defensively: entries with an unknown tool, malformed
 * color or width, or a duplicate id are dropped, and the list is capped.
 */
export function parsePresets(raw: string | null): PenPreset[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  const stored = value && typeof value === 'object' ? (value as { presets?: unknown }).presets : undefined;
  const items = Array.isArray(stored) ? stored : [];
  const seen = new Set<string>();
  const out: PenPreset[] = [];
  for (const item of items) {
    if (out.length >= PEN_PRESET_LIMIT) break;
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<Record<keyof PenPreset, unknown>>;
    const name = typeof candidate.name === 'string' ? normalizePresetName(candidate.name) : null;
    if (
      typeof candidate.id !== 'string' || !candidate.id || seen.has(candidate.id) || !name ||
      typeof candidate.toolType !== 'string' || !isPresetTool(candidate.toolType) ||
      !validColor(candidate.color) || !validWidth(candidate.width)
    ) {
      continue;
    }
    seen.add(candidate.id);
    out.push({
      id: candidate.id, name, toolType: candidate.toolType, color: candidate.color, width: candidate.width,
      ...ownSettings({ toolType: candidate.toolType, tip: candidate.tip, evenWidth: candidate.evenWidth }),
    });
  }
  return out;
}

export function serializePresets(presets: readonly PenPreset[]): string {
  return JSON.stringify({ version: 1, presets });
}
