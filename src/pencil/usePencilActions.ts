import { useCallback, useEffect, useId, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { commandForAction, gestureForEvent, resolvePencilAction, type PencilCommand, type PencilToolContext } from './pencilActions';
import type { PencilEvent } from './pencilInteraction';
import { getPencilSettings, loadPencilSettings } from './pencilPreferences';
import { markPencilPane, registerPencilPane } from './pencilFocus';
import type { PenPreset } from '../toolbar/penPresets';
import type { ToolHistory } from './useToolHistory';
import { penPresetStore } from '../toolbar/usePenPresets';
import { TOOL_BY_TYPE, type SupportedTool } from '../utils/toolPalette';

export interface PencilActionHandlers {
  /** When true, Pencil gestures in this pane do nothing (e.g. annotations are hidden). */
  inert?: boolean;
  current: PencilToolContext['current'];
  selectTool: (tool: SupportedTool) => void;
  applyPreset: (preset: PenPreset) => void;
  openColorPicker: (tool: SupportedTool) => void;
  toggleRecording: () => void;
  undo: () => void;
  /** The pane's tool history, shared with switch-back-after-erasing. */
  history: ToolHistory;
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
  useEffect(() => {
    void loadPencilSettings();
    return registerPencilPane(paneKey, (event: PencilEvent) => {
      const current = latest.current;
      if (current.inert) return;
      const settings = getPencilSettings();
      const gesture = gestureForEvent(event, settings);
      if (!gesture) return;
      const action = resolvePencilAction(settings[gesture], event.preferredAction);
      const command = commandForAction(action, {
        current: current.current,
        previousTool: current.history.previousTool(),
        lastDrawingTool: current.history.lastDrawingTool(),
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
