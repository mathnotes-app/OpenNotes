import {
  addPreset,
  deletePreset,
  movePreset,
  parsePresets,
  renamePreset,
  serializePresets,
  type PenPreset,
  type PresetChange,
  type PresetToolState,
} from './penPresets.ts';

export const PEN_PRESETS_KEY = '@opennotes:penPresets:v1';

export interface PresetStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export type PresetStoreResult = PresetChange | { ok: false; reason: 'storage' };

/**
 * Pen presets shared by every editor pane. Mutations wait for the stored list
 * to load, run one at a time, and are only kept once they are written, so a
 * failed write never leaves the toolbar showing presets that will vanish on
 * the next launch.
 */
export function createPenPresetStore(storage: PresetStorage) {
  let presets: PenPreset[] = [];
  let hydration: Promise<void> | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();

  const publish = (next: PenPreset[]) => {
    presets = next;
    listeners.forEach((listener) => listener());
  };

  function hydrate(): Promise<void> {
    hydration ??= storage
      .getItem(PEN_PRESETS_KEY)
      .then((raw) => publish(parsePresets(raw)))
      .catch((error: unknown) => {
        // A failed read keeps an empty list; the next write replaces the
        // unreadable value instead of crashing the editor.
        if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn('[PenPresets] load failed', error);
      });
    return hydration;
  }

  function mutate(change: (current: PenPreset[]) => PresetChange): Promise<PresetStoreResult> {
    const run = async (): Promise<PresetStoreResult> => {
      await hydrate();
      const result = change(presets);
      if (!result.ok) return result;
      try {
        await storage.setItem(PEN_PRESETS_KEY, serializePresets(result.presets));
      } catch {
        return { ok: false, reason: 'storage' };
      }
      publish(result.presets);
      return result;
    };
    const next = queue.then(run, run);
    queue = next;
    return next;
  }

  return {
    hydrate,
    getSnapshot: () => presets,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add: (state: PresetToolState, id: string, name: (current: PenPreset[]) => string) =>
      mutate((current) => addPreset(current, state, id, name(current))),
    rename: (id: string, name: string) => mutate((current) => renamePreset(current, id, name)),
    remove: (id: string) => mutate((current) => deletePreset(current, id)),
    move: (id: string, delta: -1 | 1) => mutate((current) => movePreset(current, id, delta)),
  };
}

export type PenPresetStore = ReturnType<typeof createPenPresetStore>;
