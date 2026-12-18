import React from 'react';
import { FloatingToolbar, type FloatingToolbarProps } from './FloatingToolbar';
import { useToolbarPresets } from '../../toolbar/useToolbarPresets';
import type { PenPreset, PresetToolState } from '../../toolbar/penPresets';

type PresetProps = 'presets' | 'activePresetId' | 'onSelectPreset' | 'onPresetLongPress' | 'onOpenPresetMenu';

export type EditorToolbarProps = Omit<FloatingToolbarProps, PresetProps> & {
  current: PresetToolState;
  onApplyPreset: (preset: PenPreset) => void;
};

/**
 * The floating toolbar plus its pen preset dialogs. Preset list and dialog
 * state live here so opening a menu or editing presets re-renders only the
 * toolbar, not the editor pane and its canvas.
 */
export function EditorToolbar({ current, onApplyPreset, ...toolbar }: EditorToolbarProps) {
  const presets = useToolbarPresets(current, onApplyPreset);
  return (
    <>
      <FloatingToolbar {...toolbar} {...presets.toolbarProps} />
      {presets.dialogs}
    </>
  );
}
