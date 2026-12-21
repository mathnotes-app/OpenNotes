import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import type { PencilGestureEvent, SystemPencilAction } from './pencilActions';

// Bridge to ios/OpenNotes/PencilInteractionModule.swift (Apple Pencil
// double-tap, squeeze and long squeeze) and, on Android, StylusButtonModule
// (the stylus side button). Builds without a module get a silent no-op:
// subscribing never errors and no events arrive.

interface PencilModule {
  getPreferredActions: () => Promise<{ tap: string; squeeze: string; squeezeSupported: boolean }>;
  addListener: (event: string) => void;
  removeListeners: (count: number) => void;
}

export interface PencilEvent extends PencilGestureEvent {
  preferredAction: SystemPencilAction;
}

export interface PencilPreferredActions {
  tap: SystemPencilAction;
  squeeze: SystemPencilAction;
  squeezeSupported: boolean;
}

const SYSTEM_ACTIONS: readonly SystemPencilAction[] = [
  'ignore', 'switchEraser', 'switchPrevious', 'showColorPalette',
  'showInkAttributes', 'showContextualPalette', 'runSystemShortcut', 'unknown',
];

interface StylusButtonModule {
  addListener: (event: string) => void;
  removeListeners: (count: number) => void;
}

const nativeModule: PencilModule | null =
  Platform.OS === 'ios' ? ((NativeModules.PencilInteractionModule as PencilModule | undefined) ?? null) : null;
const stylusModule: StylusButtonModule | null =
  Platform.OS === 'android' ? ((NativeModules.StylusButtonModule as StylusButtonModule | undefined) ?? null) : null;
const emitter = nativeModule ? new NativeEventEmitter(nativeModule) : stylusModule ? new NativeEventEmitter(stylusModule) : null;

const NATIVE_EVENTS = {
  pencilTap: 'tap',
  pencilSqueeze: 'squeeze',
  pencilLongSqueeze: 'longSqueeze',
  stylusButton: 'stylusButton',
} as const satisfies Record<string, PencilGestureEvent['kind']>;

function systemAction(value: unknown): SystemPencilAction {
  return SYSTEM_ACTIONS.includes(value as SystemPencilAction) ? (value as SystemPencilAction) : 'unknown';
}

export const pencilInteractionAvailable = nativeModule !== null;
/** Android: the app can bind the stylus side button. */
export const stylusButtonAvailable = stylusModule !== null;

export function subscribePencilEvents(listener: (event: PencilEvent) => void): () => void {
  if (!emitter) return () => undefined;
  const subscriptions = Object.entries(NATIVE_EVENTS).map(([name, kind]) =>
    emitter.addListener(name, (body: { preferredAction?: unknown; heldPastLongSqueeze?: unknown }) => {
      listener({
        kind,
        preferredAction: systemAction(body?.preferredAction),
        ...(kind === 'squeeze' ? { heldPastLongSqueeze: body?.heldPastLongSqueeze === true } : {}),
      });
    }),
  );
  return () => subscriptions.forEach((subscription) => subscription.remove());
}

export async function getPreferredPencilActions(): Promise<PencilPreferredActions | null> {
  if (!nativeModule) return null;
  const value = await nativeModule.getPreferredActions();
  return {
    tap: systemAction(value.tap),
    squeeze: systemAction(value.squeeze),
    squeezeSupported: value.squeezeSupported === true,
  };
}
