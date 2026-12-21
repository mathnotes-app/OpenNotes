import React, { useCallback } from 'react';
import { FloatingToolbar, type FloatingToolbarProps, type ToolbarButtonAnchor } from './FloatingToolbar';
import { ToolSettingsPopover, type ToolSettingsPopoverProps } from './ToolSettingsPopover';
import { useCloseThen } from '../ui/Sheet';
import { useToolbarPresets } from '../../toolbar/useToolbarPresets';
import type { PenPreset, PresetToolState } from '../../toolbar/penPresets';
import type { SupportedTool } from '../../utils/toolPalette';

type PresetProps = 'presets' | 'activePresetId' | 'onSelectPreset' | 'onPresetLongPress' | 'onOpenPresetMenu';

/** The tool whose settings popover is open, and the toolbar button it points at. */
export interface ToolPopoverState {
  toolType: SupportedTool;
  anchor: ToolbarButtonAnchor;
}

export type EditorToolbarProps = Omit<FloatingToolbarProps, PresetProps> & {
  current: PresetToolState & { eraserMode: string };
  onApplyPreset: (preset: PenPreset) => void;
  toolPopover: ToolPopoverState | null;
  onChangeToolSettings: ToolSettingsPopoverProps['onChange'];
  onCloseToolPopover: () => void;
};

/**
 * The floating toolbar, the tool settings popover and the pen preset dialogs.
 * Preset list and dialog state live here so opening a menu or editing presets
 * re-renders only the toolbar, not the editor pane and its canvas.
 */
export function EditorToolbar({
  current, onApplyPreset, toolPopover, onChangeToolSettings, onCloseToolPopover, ...toolbar
}: EditorToolbarProps) {
  const presets = useToolbarPresets(current, onApplyPreset);
  // Rename, reorder and delete open in their own menu, which iOS can only
  // present once the popover has finished closing.
  const { closeThen, onDismiss } = useCloseThen(onCloseToolPopover);
  const { openActions, ...row } = presets.popoverRow;
  const selectFromPopover = useCallback((preset: PenPreset) => {
    onApplyPreset(preset);
    onCloseToolPopover();
  }, [onApplyPreset, onCloseToolPopover]);
  return (
    <>
      <FloatingToolbar {...toolbar} {...presets.toolbarProps} />
      <ToolSettingsPopover
        visible={toolPopover !== null}
        toolType={toolPopover?.toolType ?? 'pen'}
        width={current.width}
        color={current.color}
        eraserMode={current.eraserMode}
        tip={current.tip ?? 'round'}
        evenWidth={current.evenWidth === true}
        anchor={toolPopover?.anchor ?? null}
        onChange={onChangeToolSettings}
        onClose={onCloseToolPopover}
        onDismiss={onDismiss}
        presetRow={{
          ...row,
          onSelect: selectFromPopover,
          onLongPress: (preset) => closeThen(() => openActions(preset)),
        }}
      />
      {presets.dialogs}
    </>
  );
}
