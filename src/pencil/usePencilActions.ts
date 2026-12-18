import { useCallback, useEffect, useId, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { commandForAction, resolvePencilAction, type PencilCommand } from './pencilActions';
import type { PencilEvent } from './pencilInteraction';
import { getPencilSettings, loadPencilSettings } from './pencilPreferences';
import { markPencilPane, registerPencilPane } from './pencilFocus';
import { isPresetTool, type PenPreset } from '../toolbar/penPresets';
import { penPresetStore } from '../toolbar/usePenPresets';
import { TOOL_BY_TYPE, type SupportedTool } from '../utils/toolPalette';

export interface PencilActionHandlers {
  /** When true, Pencil gestures in this pane do nothing (e.g. annotations are hidden). */
  inert?: boolean;
  current: { toolType: SupportedTool; color: string; width: number };
  selectTool: (tool: SupportedTool) => void;
  applyPreset: (preset: PenPreset) => void;
  openColorPicker: (tool: SupportedTool) => void;
  toggleRecording: () => void;
  undo: () => void;
}

const supportsColor = (tool: SupportedTool) => TOOL_BY_TYPE[tool].supportsColor;

/**
 * Acts on Apple Pencil double-tap and squeeze for one editor pane, using the
 * actions chosen in Preferences. Returns a touch handler that marks this pane
 * as the Pencil target in split view.
 */
export function usePencilActions(handlers: PencilActionHandlers) {
  const paneKey = useId();
  const latest = useRef(handlers);
  latest.current = handlers;
  const previousTool = useRef<SupportedTool | null>(null);
  const lastDrawingTool = useRef<SupportedTool>('pen');
  const lastTool = useRef(handlers.current.toolType);

  const activeTool = handlers.current.toolType;
  useEffect(() => {
    if (lastTool.current !== activeTool) previousTool.current = lastTool.current;
    lastTool.current = activeTool;
    if (isPresetTool(activeTool)) lastDrawingTool.current = activeTool;
  }, [activeTool]);

  useEffect(() => {
    void loadPencilSettings();
    return registerPencilPane(paneKey, (event: PencilEvent) => {
      const current = latest.current;
      if (current.inert) return;
      const action = resolvePencilAction(getPencilSettings()[event.gesture], event.preferredAction);
      const command = commandForAction(action, {
        current: current.current,
        previousTool: previousTool.current,
        lastDrawingTool: lastDrawingTool.current,
        presets: penPresetStore.getSnapshot(),
        supportsColor,
      });
      execute(command, current);
    });
  }, [paneKey]);

  return useCallback(() => markPencilPane(paneKey), [paneKey]);
}

function execute(command: PencilCommand, handlers: PencilActionHandlers) {
  switch (command.kind) {
    case 'selectTool':
      handlers.selectTool(command.tool);
      break;
    case 'applyPreset':
      handlers.applyPreset(command.preset);
      break;
    case 'openColorPicker':
      handlers.openColorPicker(command.tool);
      break;
    case 'toggleRecording':
      handlers.toggleRecording();
      break;
    case 'undo':
      handlers.undo();
      break;
    case 'none':
      return;
  }
  void Haptics.selectionAsync();
}
