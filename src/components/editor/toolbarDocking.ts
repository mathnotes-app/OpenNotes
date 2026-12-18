// Pure placement math for the floating editor toolbar. Every function is a
// Reanimated worklet so the drag gesture can run it on the UI thread, and none
// of them import React Native so they can be unit tested under plain Node.

export type DockedEdge = 'top' | 'bottom' | 'left' | 'right';
export type ToolbarOrientation = 'horizontal' | 'vertical';

export const EDGE_MARGIN = 12;
export const TOOLBAR_PAD = 6;
export const TOOLBAR_PAD_COMPACT = 4;
export const BUTTON_FRAME = 38;
export const BUTTON_FRAME_COMPACT = 32;
export const DIVIDER_FRAME = 9;
export const COMPACT_HORIZONTAL_BELOW = 430;

export interface Size {
  width: number;
  height: number;
}

/** Space the toolbar must stay clear of, measured from the container edges. */
export interface DockInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Number of fixed (always visible) buttons and dividers in the toolbar. */
export interface ToolbarContent {
  buttons: number;
  dividers: number;
}

export function orientationForEdge(edge: DockedEdge): ToolbarOrientation {
  'worklet';
  return edge === 'left' || edge === 'right' ? 'vertical' : 'horizontal';
}

export function isCompactFor(edge: DockedEdge, container: Size): boolean {
  'worklet';
  return orientationForEdge(edge) === 'horizontal' && container.width < COMPACT_HORIZONTAL_BELOW;
}

function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

/** Length of the toolbar along its main axis for the given content. */
export function toolbarLength(content: ToolbarContent, compact: boolean): number {
  'worklet';
  const pad = compact ? TOOLBAR_PAD_COMPACT : TOOLBAR_PAD;
  const frame = compact ? BUTTON_FRAME_COMPACT : BUTTON_FRAME;
  return pad * 2 + content.buttons * frame + content.dividers * DIVIDER_FRAME;
}

/** Room available along the main axis of a toolbar docked on `edge`. */
export function availableLength(edge: DockedEdge, container: Size, insets: DockInsets): number {
  'worklet';
  if (orientationForEdge(edge) === 'horizontal') {
    return Math.max(0, container.width - insets.left - insets.right - EDGE_MARGIN * 2);
  }
  return Math.max(0, container.height - insets.top - insets.bottom - EDGE_MARGIN * 2);
}

function fallbackEdge(edge: DockedEdge): DockedEdge {
  return orientationForEdge(edge) === 'horizontal' ? 'left' : 'top';
}

/**
 * The user picks an edge by dragging; this decides where the toolbar actually
 * docks in the current container. The preferred edge wins whenever its fixed
 * buttons fit. Otherwise the toolbar turns 90 degrees (top/bottom fall back to
 * the left side, left/right to the top). When neither fits, the orientation
 * with the most spare room is used. The preferred edge is kept by the caller,
 * so a later rotation or window resize that makes room docks it back there.
 */
export function resolveDockedEdge(
  preferred: DockedEdge,
  container: Size,
  insets: DockInsets,
  content: ToolbarContent,
): DockedEdge {
  const slack = (edge: DockedEdge) =>
    availableLength(edge, container, insets) - toolbarLength(content, isCompactFor(edge, container));
  if (slack(preferred) >= 0) return preferred;
  const alternate = fallbackEdge(preferred);
  if (slack(alternate) >= 0) return alternate;
  return slack(preferred) >= slack(alternate) ? preferred : alternate;
}

/** How many optional (preset) buttons fit after the fixed content. */
export function optionalSlots(
  edge: DockedEdge,
  container: Size,
  insets: DockInsets,
  content: ToolbarContent,
): number {
  const compact = isCompactFor(edge, container);
  const spare = availableLength(edge, container, insets) - toolbarLength(content, compact);
  const frame = compact ? BUTTON_FRAME_COMPACT : BUTTON_FRAME;
  return Math.max(0, Math.floor(spare / frame));
}

interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function bounds(bar: Size, container: Size, insets: DockInsets): Bounds {
  'worklet';
  const minX = insets.left + EDGE_MARGIN;
  const maxX = Math.max(minX, container.width - insets.right - bar.width - EDGE_MARGIN);
  const minY = insets.top + EDGE_MARGIN;
  const maxY = Math.max(minY, container.height - insets.bottom - bar.height - EDGE_MARGIN);
  return { minX, maxX, minY, maxY };
}

/** Top-left corner of a toolbar of size `bar` centered on `edge`. */
export function dockedPosition(edge: DockedEdge, bar: Size, container: Size, insets: DockInsets): Point {
  'worklet';
  const b = bounds(bar, container, insets);
  const centeredX = clamp((b.minX + b.maxX) / 2, b.minX, b.maxX);
  const centeredY = clamp((b.minY + b.maxY) / 2, b.minY, b.maxY);
  if (edge === 'bottom') return { x: centeredX, y: b.maxY };
  if (edge === 'left') return { x: b.minX, y: centeredY };
  if (edge === 'right') return { x: b.maxX, y: centeredY };
  return { x: centeredX, y: b.minY };
}

/** Keeps a toolbar being dragged inside the container. */
export function clampedDragPosition(point: Point, bar: Size, container: Size, insets: DockInsets): Point {
  'worklet';
  const b = bounds(bar, container, insets);
  return { x: clamp(point.x, b.minX, b.maxX), y: clamp(point.y, b.minY, b.maxY) };
}

/** Edge closest to the center of a toolbar released at `point`. */
export function nearestEdge(point: Point, bar: Size, container: Size, insets: DockInsets): DockedEdge {
  'worklet';
  const centerX = point.x + bar.width / 2;
  const centerY = point.y + bar.height / 2;
  const left = centerX - insets.left;
  const right = container.width - insets.right - centerX;
  const top = centerY - insets.top;
  const bottom = container.height - insets.bottom - centerY;
  const min = Math.min(left, right, top, bottom);
  if (min === right) return 'right';
  if (min === bottom) return 'bottom';
  if (min === left) return 'left';
  return 'top';
}

/** Size of a docked toolbar computed from its content, used before it is measured. */
export function estimatedBarSize(edge: DockedEdge, container: Size, content: ToolbarContent): Size {
  'worklet';
  const compact = isCompactFor(edge, container);
  const length = toolbarLength(content, compact);
  const thickness = (compact ? TOOLBAR_PAD_COMPACT : TOOLBAR_PAD) * 2 + (compact ? BUTTON_FRAME_COMPACT : BUTTON_FRAME);
  return orientationForEdge(edge) === 'horizontal'
    ? { width: length, height: thickness }
    : { width: thickness, height: length };
}
