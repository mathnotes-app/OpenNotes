import React, { useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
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
  // The switch shows the tapped value at once. Changes apply in order, so a
  // tap is never dropped, even mid-run or while an earlier change is saving.
  const [requested, setRequested] = useState<boolean | null>(null);
  const changes = useRef<Promise<void>>(Promise.resolve());
  const latestRequest = useRef(0);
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
  const toggle = (next: boolean) => {
    if (next && !folder) {
      if (!busy) void pick();
      return;
    }
    const request = ++latestRequest.current;
    setRequested(next);
    changes.current = changes.current
      .then(() => setFolderMirrorEnabled(next))
      .catch(report)
      .finally(() => { if (latestRequest.current === request) setRequested(null); });
  };
  // Keep the native switch on while the first picker is open. Sending it
  // back to off here can race the folder commit on iOS. Cancel or failure
  // clears busy without a folder, which rolls the switch back to off.
  const choosingFirstFolder = busy && !folder;
  const shown = requested ?? enabled;
  const blocked = state.status?.error === 'permission' || state.status?.error === 'missing';

  // On iOS a folder in iCloud Drive is how PDFs reach the person's other devices.
  const detail = Platform.OS === 'ios' ? `${t.portable.autoSaveDetail} ${t.portable.autoSaveDriveHint}` : t.portable.autoSaveDetail;
  const rows = [
    <SwitchRow key="switch" testID="pdf-autosave-switch" label={t.portable.autoSave}
      detail={shown ? detail : `${detail} ${t.portable.offDetail}`}
      value={choosingFirstFolder || shown} disabled={choosingFirstFolder} onChange={toggle} />,
  ];
  if (folder) {
    rows.push(<LinkRow key="folder" testID="pdf-autosave-folder" icon="folder-open-outline"
      label={blocked ? t.portable.chooseFolderAgain : t.portable.chooseFolder}
      detail={t.portable.savingTo(folder.name)} onPress={() => { if (!busy) void pick(); }} />);
  }
  if (shown) {
    rows.push(<MirrorStatusRow key="status" testID="pdf-autosave" state={state}
      onSaveNow={() => { syncMirrorNow().catch(report); }} />);
  }
  return <RowGroup>{rows}</RowGroup>;
}
