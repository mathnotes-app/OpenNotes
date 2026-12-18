import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { usePreferences } from './Preferences';

const TAG = 'opennotes-editor';

/** Keeps the display on while the editor is focused, when the user asked for it. */
export function useKeepScreenAwake() {
  const { keepScreenAwake } = usePreferences();
  useFocusEffect(useCallback(() => {
    if (!keepScreenAwake) return undefined;
    activateKeepAwakeAsync(TAG).catch(error => {
      if (__DEV__) console.warn('[useKeepScreenAwake] activate failed', error);
    });
    return () => {
      deactivateKeepAwake(TAG).catch(error => {
        if (__DEV__) console.warn('[useKeepScreenAwake] deactivate failed', error);
      });
    };
  }, [keepScreenAwake]));
}
