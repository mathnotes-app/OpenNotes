import { useEffect, useMemo, useRef } from 'react';
import { isPresetTool } from '../toolbar/penPresets';
import type { SupportedTool } from '../utils/toolPalette';

/** Which tools were used before the current one; shared by Pencil gestures and switch-back-after-erasing. */
export interface ToolHistory {
  /** Tool that was active before the current one, if any. */
  previousTool(): SupportedTool | null;
  /** Most recent drawing tool (pen, highlighter, crayon or calligraphy). */
  lastDrawingTool(): SupportedTool;
}

export function useToolHistory(activeTool: SupportedTool): ToolHistory {
  const previous = useRef<SupportedTool | null>(null);
  const lastDrawing = useRef<SupportedTool>(isPresetTool(activeTool) ? activeTool : 'pen');
  const last = useRef(activeTool);
  useEffect(() => {
    if (last.current !== activeTool) previous.current = last.current;
    last.current = activeTool;
    if (isPresetTool(activeTool)) lastDrawing.current = activeTool;
  }, [activeTool]);
  return useMemo(() => ({
    previousTool: () => previous.current,
    lastDrawingTool: () => lastDrawing.current,
  }), []);
}
