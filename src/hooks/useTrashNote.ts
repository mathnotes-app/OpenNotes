import { useCallback } from 'react';
import { Alert } from 'react-native';
import { trashNote } from '../services/trash';
import { t } from '../i18n';
import type { NoteMetadata } from '../types/note';
import { usePreferences } from './Preferences';

/**
 * Moves a note to Trash, asking first unless the user turned confirmation off.
 * Every screen that trashes notes goes through here so the setting applies everywhere.
 */
export function useTrashNote(refresh: () => Promise<void>, source: string) {
  const { confirmTrash } = usePreferences();
  return useCallback((note: NoteMetadata) => {
    const moveToTrash = async () => {
      try {
        await trashNote(note.id);
        await refresh();
      } catch (error) {
        if (__DEV__) console.warn(`[${source}] delete note failed`, error);
        Alert.alert(t.library.couldNotDeleteNote, t.common.pleaseTryAgain);
      }
    };
    if (!confirmTrash) {
      void moveToTrash();
      return;
    }
    Alert.alert(t.library.deleteNoteTitle, 'You can restore this notebook from Trash.', [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.common.delete, style: 'destructive', onPress: () => void moveToTrash() },
    ]);
  }, [confirmTrash, refresh, source]);
}
