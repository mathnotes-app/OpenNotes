import React, { useCallback, useState } from 'react';
import { useBackupToggle } from '../../hooks/useBackupToggle';
import { driveSupported } from '../../services/iCloudDrive';
import { t } from '../../i18n';
import { ICloudDriveSettings } from '../library/ICloudDriveSettings';
import { DrivePdfRows } from './DrivePdfRows';
import { SettingsSection, SwitchRow } from './SettingsRows';
import { refreshPdfMirror } from '../../services/portable/pdfMirror';

/** Hidden entirely on platforms with neither iCloud backup nor iCloud Drive. */
export function BackupSection({ visible }: { visible: boolean }) {
  const { backupSupported, backupEnabled, backupSubtitle, toggleBackup } = useBackupToggle();
  const [driveOn, setDriveOn] = useState(false);
  const driveChanged = useCallback((enabled: boolean) => {
    setDriveOn(enabled);
    if (enabled) refreshPdfMirror();
  }, []);
  if (!backupSupported && !driveSupported) return null;
  return <SettingsSection title={t.settings.sections.backup} testID="settings-section-backup">
    {backupSupported && backupEnabled !== null ? <SwitchRow testID="settings-backup-switch" label={t.backup.rowTitle}
      detail={backupSubtitle} value={backupEnabled} onChange={toggleBackup} /> : null}
    {driveSupported ? <ICloudDriveSettings visible={visible} bordered={false} onEnabledChange={driveChanged} /> : null}
    {driveSupported && driveOn ? <DrivePdfRows /> : null}
  </SettingsSection>;
}
