import { useEffect, useSyncExternalStore } from 'react';
import {
  loadMirrorSettings, mirrorSnapshot, mirrorSupported, observeMirror, type MirrorSnapshot,
} from '../services/portable/pdfMirror';

/** Auto-save PDF settings and the live status of each destination. */
export function usePdfMirror(): MirrorSnapshot {
  const snapshot = useSyncExternalStore(observeMirror, mirrorSnapshot);
  useEffect(() => {
    if (!mirrorSupported) return;
    loadMirrorSettings().catch(error => console.warn('[usePdfMirror] settings unavailable', error));
  }, []);
  return snapshot;
}
