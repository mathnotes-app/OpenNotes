import { useCallback, useEffect, useId, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { commandForAction, resolvePencilAction, type PencilCommand } from './pencilActions';
import { subscribePencilEvents } from './pencilInteraction';
import { getPencilSettings, usePencilSettings } from './pencilPreferences';
import { isPencilPaneActive, markPencilPane, registerPencilPane } from './pencilFocus';
import { isPresetTool, type PenPreset, type PresetToolState } from '../toolbar/penPresets';
import { TOOL_BY_TYPE, type SupportedTool } from '../utils/toolPalette';

export interface PencilActionHandlers {
  current: PresetToolState;
  presets: readonly PenPreset[];
  selectTool: (tool: SupportedTool) => void;
  applyPreset: (preset: PenPreset) => void;
  openColorPicker: (tool: SupportedTool) => void;
  toggleRecording: () => void;
  undo: () => void;
}

function supportsColor(tool: string): boolean {
  return TOOL_BY_TYPE[tool as SupportedTool]?.supportsColor ?? false;
}

function isSupportedTool(tool: string): tool is SupportedTool {
  return tool in TOOL_BY_TYPE;
}

/**
 * Acts on Apple Pencil double-tap and squeeze for one editor pane, using the
 * actions chosen in Preferences. Returns a touch handler that marks this pane
 * as the Pencil target in split view.
 */
export function usePencilActions(handlers: PencilActionHandlers) {
  usePencilSettings();
  const paneKey = useId();
  const latest = useRef(handlers);
  latest.current = handlers;
  const previousTool = useRef<string | null>(null);
  const lastDrawingTool = useRef<string>('pen');
  const lastTool = useRef(handlers.current.toolType);

  const activeTool = handlers.current.toolType;
  useEffect(() => {
    if (lastTool.current !== activeTool) previousTool.current = lastTool.current;
    lastTool.current = activeTool;
    if (isPresetTool(activeTool)) lastDrawingTool.current = activeTool;
  }, [activeTool]);

  useEffect(() => registerPencilPane(paneKey), [paneKey]);

  useEffect(() => subscribePencilEvents((event) => {
    if (!isPencilPaneActive(paneKey)) return;
    const current = latest.current;
    const configured = getPencilSettings()[event.gesture];
    const action = resolvePencilAction(configured, event.preferredAction);
    const command = commandForAction(action, {
      current: current.current,
      previousTool: previousTool.current,
      lastDrawingTool: lastDrawingTool.current,
      presets: current.presets,
      supportsColor,
    });
    execute(command, current);
  }), [paneKey]);

  return useCallback(() => markPencilPane(paneKey), [paneKey]);
}

function execute(command: PencilCommand, handlers: PencilActionHandlers) {
  switch (command.kind) {
    case 'selectTool':
      if (isSupportedTool(command.tool)) handlers.selectTool(command.tool);
      break;
    case 'applyPreset':
      handlers.applyPreset(command.preset);
      break;
    case 'openColorPicker':
      if (isSupportedTool(command.tool)) handlers.openColorPicker(command.tool);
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
