import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OPEN_NOTES_LINKS, openExternalLink } from '../services/externalLinks';
import { recordPromptActivity } from '../services/promptActivityService';

const DISMISSED_KEY = '@opennotes:mathnotes-invitation-dismissed:v1';
const MIN_NOTES = 3;

/**
 * Eligibility and actions for the optional MathNotes invitation. `canShow` is
 * whether the library is on screen and settled; `ready` is false until the
 * stored dismissal has been read, so other library cards can wait rather than
 * flash in and out.
 */
export function useMathNotesInvitation(noteCount: number, canShow: boolean) {
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(DISMISSED_KEY).then(value => {
      if (active) setDismissed(value === 'true');
    }).catch(error => {
      // Fail closed if the preference cannot be read, so it never becomes a nag.
      if (__DEV__) console.warn('[MathNotesInvitation] could not read dismissal', error);
      if (active) setDismissed(true);
    });
    return () => { active = false; };
  }, []);

  const eligible = canShow && Platform.OS === 'ios' && dismissed === false && noteCount >= MIN_NOTES;

  useEffect(() => {
    if (eligible) void recordPromptActivity('mathNotesInvitation');
  }, [eligible]);

  const dismiss = useCallback(async () => {
    setDismissed(true);
    // Dismissal counts on its own day too (the card may have been shown before midnight).
    void recordPromptActivity('mathNotesInvitation');
    try {
      await AsyncStorage.setItem(DISMISSED_KEY, 'true');
    } catch (error) {
      if (__DEV__) console.warn('[MathNotesInvitation] could not save dismissal', error);
    }
  }, []);

  const open = useCallback(async () => {
    if (await openExternalLink(OPEN_NOTES_LINKS.mathNotes, 'MathNotesInvitation')) await dismiss();
  }, [dismiss]);

  return { ready: dismissed !== null, eligible, dismiss, open };
}
