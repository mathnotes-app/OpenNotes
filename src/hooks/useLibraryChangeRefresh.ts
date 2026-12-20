import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { onMirrorSignal } from '../services/portable/mirrorSignals';

/** Catalog writes often come in bursts (an import commits in batches). */
const COALESCE_MS = 150;

/**
 * Reloads a library screen whenever the catalog is written while the screen is
 * focused, for example by an import from Settings, which opens as a sheet and
 * so never changes focus. Unfocused screens reload on focus instead, so note
 * autosaves in the editor never reload a hidden library.
 */
export function useLibraryChangeRefresh(refresh: () => Promise<void>): void {
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = onMirrorSignal(signal => {
      if (signal.kind !== 'library' || timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        refresh().catch(error => console.warn('[library] could not reload after a change', error));
      }, COALESCE_MS);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [refresh]));
}
