import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { ContinuousDocumentCanvasRef } from '@mathnotes/mobile-ink';
import type { ViewportTransformStore } from '../../hooks/useViewportTransform';
import { t } from '../../i18n';
import { readZoomLock, saveZoomLock } from '../../services/zoomLockStore';
import { MAX_ZOOM, MIN_ZOOM, fitScaleForWidth, lockRatio, lockedScale } from '../../utils/zoomLock';

/**
 * Per-note locked zoom. While locked, pinching cannot change the scale and
 * double-tap zoom is off, but scrolling and page swiping work as usual. The
 * canvas bounds are pinned to the locked scale. The fit scale comes from the
 * pane width, never from the pinned viewport, so a rotation or split view
 * re-applies the same ratio instead of compounding it.
 */
export function useZoomLock({ noteId, canvasRef, store, paneWidth, ready }: {
  noteId: string;
  canvasRef: React.RefObject<ContinuousDocumentCanvasRef | null>;
  store: ViewportTransformStore;
  paneWidth: number;
  /** Whether the canvas has loaded and can be zoomed. */
  ready: boolean;
}) {
  const [ratio, setRatio] = useState<number | null>(null);
  const ratioRef = useRef(ratio);
  ratioRef.current = ratio;
  const fitScale = fitScaleForWidth(paneWidth);
  const scale = useMemo(() => (ratio === null ? null : lockedScale(ratio, fitScale)), [fitScale, ratio]);

  useEffect(() => {
    let active = true;
    readZoomLock(noteId)
      .then(stored => { if (active) setRatio(stored); })
      .catch(error => console.warn('[useZoomLock] could not read the zoom lock', error));
    return () => { active = false; };
  }, [noteId]);

  // Runs after the canvas received the pinned bounds, so zoomTo lands exactly on them.
  useEffect(() => {
    if (ready && scale !== null) canvasRef.current?.zoomTo(scale, { animated: false });
  }, [canvasRef, ready, scale]);

  const toggle = useCallback(() => {
    const previous = ratioRef.current;
    const next = previous === null ? lockRatio(store.getSnapshot()?.scale ?? fitScale, fitScale) : null;
    setRatio(next);
    saveZoomLock(noteId, next).catch(error => {
      console.warn('[useZoomLock] could not save the zoom lock', error);
      setRatio(previous);
      Alert.alert(t.zoomLock.saveFailed, t.common.pleaseTryAgain);
    });
  }, [fitScale, noteId, store]);

  return {
    locked: ratio !== null,
    ratio,
    toggle,
    minScale: scale ?? MIN_ZOOM,
    maxScale: scale ?? MAX_ZOOM,
  };
}
