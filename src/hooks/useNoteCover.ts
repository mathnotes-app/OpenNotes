import { useCallback, useRef, useState } from 'react';
import { Alert, InteractionManager, Platform } from 'react-native';
import { pickFromLibrary } from '../services/imageInsertStorage';
import { updateMetadata } from '../services/notesRepo';
import type { NoteMetadata } from '../types/note';
import { t } from '../i18n';

/**
 * Cover choice for library notes: a built-in cover, a photo, or the page
 * preview. A photo and a built-in cover replace each other.
 */
export function useNoteCover(refresh: () => Promise<void>) {
  const [coverNote, setCoverNote] = useState<NoteMetadata | null>(null);
  const pendingPhoto = useRef<NoteMetadata | null>(null);

  const update = useCallback(async (note: NoteMetadata, patch: Pick<NoteMetadata, 'customCoverUri' | 'coverPreset'>) => {
    const updated = await updateMetadata(note.id, patch);
    if (!updated) throw new Error('Note no longer exists');
    await refresh();
  }, [refresh]);

  const presentPendingCover = useCallback(() => {
    const note = pendingPhoto.current;
    pendingPhoto.current = null;
    if (!note) return;
    void (async () => {
      try {
        const image = await pickFromLibrary(note.id);
        if (!image) return;
        await update(note, { customCoverUri: image.uri, coverPreset: null });
      } catch (error) {
        if (__DEV__) console.warn('[NoteCover] choose failed', error);
        Alert.alert(t.preferences.coverError,
          error instanceof Error && error.message === 'photo-access-denied' ? t.preferences.photoAccess : t.common.pleaseTryAgain);
      }
    })();
  }, [update]);

  /** Opens the cover picker. Call it after the note's menu has closed. */
  const chooseCover = useCallback((note: NoteMetadata) => setCoverNote(note), []);
  const closeCoverPicker = useCallback(() => setCoverNote(null), []);

  const pickPreset = useCallback((presetId: string | null) => {
    const note = coverNote;
    setCoverNote(null);
    if (!note) return;
    void update(note, { customCoverUri: null, coverPreset: presetId }).catch(error => {
      if (__DEV__) console.warn('[NoteCover] preset failed', error);
      Alert.alert(t.preferences.coverError, t.common.pleaseTryAgain);
    });
  }, [coverNote, update]);

  const choosePhoto = useCallback(() => {
    pendingPhoto.current = coverNote;
    setCoverNote(null);
    // The photo picker is a modal: iOS opens it once the sheet's dismissal
    // finishes (onDismiss). Android has no such callback, so wait instead.
    if (Platform.OS !== 'ios') InteractionManager.runAfterInteractions(presentPendingCover);
  }, [coverNote, presentPendingCover]);

  const removeCover = useCallback(async (note: NoteMetadata) => {
    try {
      await update(note, { customCoverUri: null, coverPreset: null });
    } catch (error) {
      if (__DEV__) console.warn('[NoteCover] remove failed', error);
      Alert.alert(t.preferences.coverError, t.common.pleaseTryAgain);
    }
  }, [update]);

  return {
    chooseCover,
    removeCover,
    /** Spread onto <CoverPickerSheet />. */
    coverPicker: {
      note: coverNote,
      onPickPreset: pickPreset,
      onChoosePhoto: choosePhoto,
      onClose: closeCoverPicker,
      onDismiss: presentPendingCover,
    },
  };
}
