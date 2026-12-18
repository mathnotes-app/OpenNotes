import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import type { PencilGesture, SystemPencilAction } from './pencilActions';

// Bridge to ios/OpenNotes/PencilInteractionModule.swift. Android and older
// binaries without the module get a silent no-op: subscribing never errors
// and no events arrive.

interface PencilModule {
  getPreferredActions: () => Promise<{ tap: string; squeeze: string; squeezeSupported: boolean }>;
  addListener: (event: string) => void;
  removeListeners: (count: number) => void;
}

export interface PencilEvent {
  gesture: PencilGesture;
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

const nativeModule: PencilModule | null =
  Platform.OS === 'ios' ? ((NativeModules.PencilInteractionModule as PencilModule | undefined) ?? null) : null;
const emitter = nativeModule ? new NativeEventEmitter(nativeModule) : null;

function systemAction(value: unknown): SystemPencilAction {
  return SYSTEM_ACTIONS.includes(value as SystemPencilAction) ? (value as SystemPencilAction) : 'unknown';
}

export const pencilInteractionAvailable = nativeModule !== null;

export function subscribePencilEvents(listener: (event: PencilEvent) => void): () => void {
  if (!emitter) return () => undefined;
  const subscriptions = (['tap', 'squeeze'] as const).map((gesture) =>
    emitter.addListener(gesture === 'tap' ? 'pencilTap' : 'pencilSqueeze', (body: { preferredAction?: unknown }) => {
      listener({ gesture, preferredAction: systemAction(body?.preferredAction) });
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
