import { useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { catalogStore } from '../services/catalogEnv';
import {
  checkBackupRestoreAvailable,
  performBackupRestore,
  resumeBackupRestoreIfIncomplete,
  scheduleBackupSync,
} from '../services/backupService';
import { formatRelative } from '../utils/relativeTime';
import { t } from '../i18n';
import { BACKUP_SUPPORTED, useBackupToggle, type BackupToggle } from './useBackupToggle';

/**
 * Backup state for the library screen: the enable switch, a status line, and
 * a one-time restore offer when the library is empty but a backup exists
 * (fresh install after the app was deleted).
 *
 * `canAutoSync` gates the automatic restore-check/startup-sync until
 * onboarding has finished, so nothing is mirrored before a fresh user has
 * answered the backup question. An explicit choice always syncs immediately.
 */
export function useBackup(
  refreshLibrary: () => Promise<void>,
  canAutoSync = true,
): BackupToggle {
  const restorePromptShownRef = useRef(false);

  const offerRestore = useCallback(async () => {
    if (restorePromptShownRef.current) return;
    const availability = await checkBackupRestoreAvailable();
    if (!availability || restorePromptShownRef.current) {
      // Heal any interrupted restore first: notes whose titles arrived but
      // whose content files are still only in iCloud (a fresh install can
      // race the metadata sync). Copies only what is missing; silent.
      const resumed = await resumeBackupRestoreIfIncomplete();
      if (resumed && resumed.status !== 'unavailable' && resumed.restored > 0) {
        await catalogStore.invalidate();
        await refreshLibrary();
      }
      // No restore pending: safe to start the catch-up push. It retries a
      // backup that failed last session and mirrors pre-existing data after
      // an app update; a no-op copy-wise when the mirror is current. It is
      // deliberately NOT scheduled while a restore offer is on screen - the
      // engine's empty-local guard also protects the backup, but the order
      // here makes the race impossible rather than merely survivable.
      scheduleBackupSync();
      return;
    }
    restorePromptShownRef.current = true;

    const when = availability.lastBackupAt
      ? formatRelative(new Date(availability.lastBackupAt).toISOString())
      : null;
    Alert.alert(
      t.backup.restoreTitle,
      t.backup.restoreMessage(t.library.noteCount(availability.noteCount), when),
      [
        {
          text: t.common.notNow,
          style: 'cancel',
          onPress: () => scheduleBackupSync(),
        },
        {
          text: t.backup.restoreAction,
          onPress: () => {
            void (async () => {
              const result = await performBackupRestore();
              await catalogStore.invalidate();
              await refreshLibrary();
              scheduleBackupSync();
              if (result.status === 'ok') {
                Alert.alert(t.backup.restoreCompleteTitle, t.backup.restoreCompleteMessage(result.restored));
              } else {
                Alert.alert(
                  t.backup.restoreProblemsTitle,
                  result.status === 'partial'
                    ? t.backup.restorePartialMessage(result.restored, result.failed)
                    : t.backup.restoreUnavailableMessage,
                );
              }
            })();
          },
        },
      ],
    );
  }, [refreshLibrary]);

  useEffect(() => {
    if (!BACKUP_SUPPORTED || !canAutoSync) return;
    void offerRestore();
  }, [canAutoSync, offerRestore]);

  return useBackupToggle();
}
