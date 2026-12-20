import React, { useState } from 'react';
import { Alert } from 'react-native';
import { usePdfMirror } from '../../hooks/usePdfMirror';
import { t } from '../../i18n';
import {
  chooseMirrorFolder, setFolderMirrorEnabled, syncMirrorNow,
} from '../../services/portable/pdfMirror';
import { LinkRow, RowGroup, SwitchRow } from './SettingsRows';
import { MirrorStatusRow } from './MirrorStatusRow';
import { errorText } from './mirrorStatusText';

function report(error: unknown) {
  console.warn('[AutoSavePdfRows] action failed', error);
  Alert.alert(t.portable.autoSave, error instanceof Error ? error.message : t.common.pleaseTryAgain);
}

/** "Auto-save PDFs" to a folder the user picks (Files on iOS, any document provider on Android). */
export function AutoSavePdfRows() {
  const { settings, folder: state } = usePdfMirror();
  const [busy, setBusy] = useState(false);
  if (!settings) return null;
  const folder = settings.folder;
  const enabled = !!folder?.enabled;

  const pick = async () => {
    setBusy(true);
    try {
      const picked = await chooseMirrorFolder();
      if (picked && picked.state !== 'ready') {
        Alert.alert(t.portable.autoSave, errorText(t.portable, picked.state === 'permission' ? 'permission' : 'missing'));
      }
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (next: boolean) => {
    if (next && !folder) return pick();
    setBusy(true);
    try {
      await setFolderMirrorEnabled(next);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  };
  const blocked = state.status?.error === 'permission' || state.status?.error === 'missing';

  const rows = [
    <SwitchRow key="switch" testID="pdf-autosave-switch" label={t.portable.autoSave}
      detail={enabled ? t.portable.autoSaveDetail : `${t.portable.autoSaveDetail} ${t.portable.offDetail}`}
      value={enabled} onChange={value => { if (!busy) void toggle(value); }} />,
  ];
  if (folder) {
    rows.push(<LinkRow key="folder" testID="pdf-autosave-folder" icon="folder-open-outline"
      label={blocked ? t.portable.chooseFolderAgain : t.portable.chooseFolder}
      detail={t.portable.savingTo(folder.name)} onPress={() => { if (!busy) void pick(); }} />);
  }
  if (enabled) {
    rows.push(<MirrorStatusRow key="status" testID="pdf-autosave" state={state}
      onSaveNow={() => { syncMirrorNow().catch(report); }} />);
  }
  return <RowGroup>{rows}</RowGroup>;
}
