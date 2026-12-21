import React, { useCallback, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { ItemActionsMenu } from '../components/library/ItemActionsMenu';
import { RenameDialog } from '../components/library/RenameDialog';
import { PresetMenu, type SaveAvailability } from '../components/editor/PresetMenu';
import { TOOL_BY_TYPE } from '../utils/toolPalette';
import { presetId } from '../utils/id';
import { t } from '../i18n';
import {
  PEN_PRESET_LIMIT,
  activePresetId,
  defaultPresetName,
  isPresetTool,
  normalizePresetName,
  presetMatches,
  type PenPreset,
  type PresetToolState,
} from './penPresets';
import type { PresetStoreResult } from './penPresetStore';
import { penPresetStore, usePenPresets } from './usePenPresets';

type Dialog =
  | { kind: 'menu' }
  | { kind: 'actions'; preset: PenPreset }
  | { kind: 'rename'; preset: PenPreset }
  | null;

function reportFailure(result: PresetStoreResult) {
  if (result.ok) return;
  if (result.reason === 'full') Alert.alert(t.penPresets.fullTitle, t.penPresets.full(PEN_PRESET_LIMIT));
  else if (result.reason === 'unsupportedTool') Alert.alert(t.penPresets.title, t.penPresets.unsupported);
  else if (result.reason === 'storage') Alert.alert(t.penPresets.title, t.penPresets.saveFailed);
  // 'duplicate' is explained by save(); 'notFound' means the preset was already removed (for example from the
  // other split pane); the list on screen is already current.
}

function run(operation: Promise<PresetStoreResult>) {
  void operation.then(reportFailure, () => Alert.alert(t.penPresets.title, t.penPresets.saveFailed));
}

/**
 * Pen preset state and dialogs for one editor pane. Returns the props the
 * floating toolbar needs and the dialogs to render beside it.
 */
export function useToolbarPresets(current: PresetToolState, applyPreset: (preset: PenPreset) => void) {
  const presets = usePenPresets();
  const activeId = activePresetId(presets, current);
  const [dialog, setDialog] = useState<Dialog>(null);
  // iOS cannot present a modal while another is dismissing; open the next one
  // from the dismissal callback instead.
  const afterDismiss = useRef<Dialog>(null);

  const openAfterClosing = useCallback((next: Dialog) => {
    if (Platform.OS === 'ios') {
      afterDismiss.current = next;
      setDialog(null);
    } else {
      setDialog(next);
    }
  }, []);

  const handleDismiss = useCallback(() => {
    const next = afterDismiss.current;
    afterDismiss.current = null;
    if (next) setDialog(next);
  }, []);

  const confirmDelete = useCallback((preset: PenPreset) => {
    Alert.alert(t.penPresets.deleteTitle(preset.name), undefined, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.penPresets.delete, style: 'destructive', onPress: () => run(penPresetStore.remove(preset.id)) },
    ]);
  }, []);

  const save = useCallback(() => {
    if (!isPresetTool(current.toolType)) {
      reportFailure({ ok: false, reason: 'unsupportedTool' });
      return;
    }
    const toolType = current.toolType;
    const label = TOOL_BY_TYPE[toolType].label;
    run(penPresetStore.add(current, presetId(), (list) => defaultPresetName(list, toolType, label)).then((result) => {
      if (!result.ok && result.reason === 'duplicate') {
        const existing = penPresetStore.getSnapshot().find((preset) => presetMatches(preset, current));
        if (existing) Alert.alert(t.penPresets.title, t.penPresets.duplicate(existing.name));
      }
      return result;
    }));
  }, [current]);

  const matching = presets.find((preset) => preset.id === activeId);
  const saveAvailability: SaveAvailability = !isPresetTool(current.toolType)
    ? { kind: 'unsupportedTool' }
    : matching ? { kind: 'duplicate', name: matching.name }
    : presets.length >= PEN_PRESET_LIMIT ? { kind: 'full' } : { kind: 'available' };

  const toolbarProps = {
    presets,
    activePresetId: activeId,
    onSelectPreset: applyPreset,
    onPresetLongPress: (preset: PenPreset) => setDialog({ kind: 'actions', preset }),
    onOpenPresetMenu: () => setDialog({ kind: 'menu' }),
  };

  /** Props for the Presets row in a pen tool's popover; the caller closes the popover around them. */
  const popoverRow = {
    presets,
    activeId,
    onSave: save,
    openActions: (preset: PenPreset) => setDialog({ kind: 'actions', preset }),
  };

  const actionsPreset = dialog?.kind === 'actions' ? dialog.preset : null;
  const renamePreset = dialog?.kind === 'rename' ? dialog.preset : null;
  const actionsIndex = actionsPreset ? presets.findIndex((preset) => preset.id === actionsPreset.id) : -1;

  const dialogs = (
    <>
      <PresetMenu
        visible={dialog?.kind === 'menu'}
        presets={presets}
        activeId={activeId}
        saveAvailability={saveAvailability}
        onSave={save}
        onSelect={(preset) => {
          applyPreset(preset);
          setDialog(null);
        }}
        onMove={(preset, delta) => run(penPresetStore.move(preset.id, delta))}
        onRename={(preset) => openAfterClosing({ kind: 'rename', preset })}
        onDelete={confirmDelete}
        onClose={() => setDialog(null)}
        onDismiss={handleDismiss}
      />
      <ItemActionsMenu
        visible={actionsPreset !== null}
        title={actionsPreset?.name}
        onClose={() => setDialog(null)}
        actions={actionsPreset ? [
          {
            key: 'rename',
            label: t.penPresets.rename,
            afterDismiss: true,
            onPress: () => setDialog({ kind: 'rename', preset: actionsPreset }),
          },
          ...(actionsIndex > 0 ? [{
            key: 'earlier',
            label: t.penPresets.moveEarlier,
            onPress: () => run(penPresetStore.move(actionsPreset.id, -1)),
          }] : []),
          ...(actionsIndex >= 0 && actionsIndex < presets.length - 1 ? [{
            key: 'later',
            label: t.penPresets.moveLater,
            onPress: () => run(penPresetStore.move(actionsPreset.id, 1)),
          }] : []),
          {
            key: 'delete',
            label: t.penPresets.delete,
            destructive: true,
            afterDismiss: true,
            onPress: () => confirmDelete(actionsPreset),
          },
        ] : []}
      />
      <RenameDialog
        visible={renamePreset !== null}
        title={t.penPresets.renameTitle}
        initialValue={renamePreset?.name ?? ''}
        placeholder={t.penPresets.namePlaceholder}
        validate={(value) => normalizePresetName(value) !== null}
        onCancel={() => setDialog(null)}
        onConfirm={(value) => {
          if (renamePreset) run(penPresetStore.rename(renamePreset.id, value));
          setDialog(null);
        }}
      />
    </>
  );

  return { toolbarProps, popoverRow, dialogs };
}
