import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createPenPresetStore } from './penPresetStore';
import type { PenPreset } from './penPresets';

/** App-wide pen presets, persisted in AsyncStorage and shared by split panes. */
export const penPresetStore = createPenPresetStore(AsyncStorage);

export function usePenPresets(): PenPreset[] {
  useEffect(() => {
    void penPresetStore.hydrate();
  }, []);
  return useSyncExternalStore(penPresetStore.subscribe, penPresetStore.getSnapshot);
}
