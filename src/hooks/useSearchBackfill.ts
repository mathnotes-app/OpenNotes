import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { onMirrorSignal } from '../services/portable/mirrorSignals';
import { scheduleLibraryBackfill } from '../search/indexScheduler';

/** Catalog writes come in bursts (an import commits in batches). */
const COALESCE_MS = 500;

function backfill(): void {
  scheduleLibraryBackfill().catch((error: unknown) => {
    if (__DEV__) console.warn('[search] backfill scheduling failed', error);
  });
}

/**
 * While a library screen is on screen, indexes notes that are new, changed or
 * not yet indexed (for example after an update, a restore, a sync or an
 * import), and drops indexes of deleted notes. Catalog writes while the screen
 * stays focused, such as an import from the Settings sheet, schedule it again.
 */
export function useSearchBackfill(enabled: boolean): void {
  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    backfill();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = onMirrorSignal(signal => {
      if (signal.kind !== 'library' || timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        backfill();
      }, COALESCE_MS);
    });
    return () => {
      unsubscribe();
      if (timer !== null) clearTimeout(timer);
    };
  }, [enabled]));
}
