import React, { useState } from 'react';
import { Alert } from 'react-native';
import { usePdfMirror } from '../../hooks/usePdfMirror';
import { t } from '../../i18n';
import { driveMirrorSupported, setDriveMirrorEnabled, syncMirrorNow } from '../../services/portable/pdfMirror';
import { RowGroup, SwitchRow } from './SettingsRows';
import { MirrorStatusRow } from './MirrorStatusRow';

/** iOS: "Also save PDFs to iCloud Drive". Shown only while iCloud Drive sync is on. */
export function DrivePdfRows() {
  const { settings, icloud: state } = usePdfMirror();
  const [busy, setBusy] = useState(false);
  if (!driveMirrorSupported || !settings) return null;
  const enabled = settings.icloud.enabled;
  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      await setDriveMirrorEnabled(next);
    } catch (error) {
      console.warn('[DrivePdfRows] toggle failed', error);
      Alert.alert(t.portable.icloudToggle, t.drive.unavailable);
    } finally {
      setBusy(false);
    }
  };
  const folderName = settings.icloud.folderName;
  return <RowGroup>
    <SwitchRow testID="pdf-icloud-switch" label={t.portable.icloudToggle}
      detail={enabled && folderName ? t.portable.icloudFolder(folderName) : t.portable.icloudDetail}
      value={enabled} onChange={value => { if (!busy) void toggle(value); }} />
    {enabled ? <MirrorStatusRow testID="pdf-icloud" state={state}
      onSaveNow={() => { syncMirrorNow().catch(error => console.warn('[DrivePdfRows] save failed', error)); }} /> : null}
  </RowGroup>;
}
