import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { Alert, Platform } from 'react-native';
import {
  getBackupUploadStatus,
  isBackupAvailable,
  isBackupEnabled,
  setBackupEnabled,
} from '../services/backupService';
import { t } from '../i18n';

export const BACKUP_SUPPORTED = Platform.OS === 'ios';

interface BackupStatus {
  /** null until read; the switch is hidden until known. */
  enabled: boolean | null;
  available: boolean | null;
  pendingUploads: number;
}

// One status shared by every backup switch (library sheet, Settings), read
// from the backup service once per launch and updated in place on changes.
let status: BackupStatus = { enabled: null, available: null, pendingUploads: 0 };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function update(patch: Partial<BackupStatus>) {
  status = { ...status, ...patch };
  listeners.forEach(listener => listener());
}

function load(): Promise<void> {
  loading ??= Promise.all([isBackupEnabled(), isBackupAvailable()])
    .then(([enabled, available]) => update({ enabled, available }))
    .catch(error => {
      if (__DEV__) console.warn('[useBackupToggle] status read failed', error);
      loading = null;
    });
  return loading;
}

/** Upload progress changes on its own, so each newly shown switch re-reads it. */
async function refreshUploads() {
  await load();
  if (!status.enabled || !status.available) return;
  try {
    const upload = await getBackupUploadStatus();
    if (upload && upload.pending !== status.pendingUploads) update({ pendingUploads: upload.pending });
  } catch (error) {
    if (__DEV__) console.warn('[useBackupToggle] upload status read failed', error);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export interface BackupToggle {
  backupSupported: boolean;
  backupEnabled: boolean | null;
  backupSubtitle: string;
  /** Turning off asks for confirmation first. */
  toggleBackup: (enabled: boolean) => void;
  /** Sets the preference without confirmation (onboarding answers). */
  setBackupPreference: (enabled: boolean) => void;
}

export function useBackupToggle(): BackupToggle {
  const { enabled, available, pendingUploads } = useSyncExternalStore(subscribe, () => status);
  useEffect(() => { if (BACKUP_SUPPORTED) void refreshUploads(); }, []);

  const setBackupPreference = useCallback((next: boolean) => {
    const previous = status.enabled;
    update({ enabled: next });
    setBackupEnabled(next).catch(error => {
      if (__DEV__) console.warn('[useBackupToggle] save failed', error);
      update({ enabled: previous });
      Alert.alert(t.backup.rowTitle, t.common.pleaseTryAgain);
    });
  }, []);

  const toggleBackup = useCallback((next: boolean) => {
    if (next) {
      setBackupPreference(true);
      return;
    }
    Alert.alert(t.backup.turnOffTitle, t.backup.turnOffMessage, [
      { text: t.backup.keepOn, style: 'cancel' },
      { text: t.backup.turnOffConfirm, style: 'destructive', onPress: () => setBackupPreference(false) },
    ]);
  }, [setBackupPreference]);

  const backupSubtitle =
    enabled === false
      ? t.backup.statusOff
      : available === false
        ? t.backup.statusUnavailable
        : pendingUploads > 0
          ? t.backup.statusUploading(pendingUploads)
          : t.backup.statusAutomatic;

  return { backupSupported: BACKUP_SUPPORTED, backupEnabled: enabled, backupSubtitle, toggleBackup, setBackupPreference };
}
