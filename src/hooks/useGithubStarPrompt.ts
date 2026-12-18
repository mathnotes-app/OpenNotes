import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { OPEN_NOTES_LINKS, openExternalLink } from '../services/externalLinks';
import {
  dismissGithubStarPrompt,
  isGithubStarPromptEligible,
  markGithubStarDone,
  recordGithubStarAppOpen,
} from '../services/githubStarService';

/**
 * State and actions for the inline GitHub star card in the library.
 * `suppressed` is true while another promotional card owns the slot; the
 * card then stays hidden until the next evaluation, which also sees that
 * promotion's activity for today.
 */
export function useGithubStarPrompt({ suppressed }: { suppressed: boolean }) {
  const [visible, setVisible] = useState(false);
  const suppressedRef = useRef(suppressed);
  const actionInFlightRef = useRef(false);
  const evaluationRef = useRef(0);
  suppressedRef.current = suppressed;

  useEffect(() => {
    if (suppressed) setVisible(false);
  }, [suppressed]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      recordGithubStarAppOpen().catch(error => {
        if (__DEV__) console.warn('[useGithubStarPrompt] could not record app open', error);
      });
    });
    return () => subscription.remove();
  }, []);

  /** Re-checks every rule; call after the other automatic prompts have run. */
  const evaluate = useCallback(async () => {
    const evaluation = ++evaluationRef.current;
    if (suppressedRef.current) {
      setVisible(false);
      return;
    }
    let eligible = false;
    try {
      eligible = await isGithubStarPromptEligible();
    } catch (error) {
      // Fail closed: an unreadable state must never turn the card into a nag.
      if (__DEV__) console.warn('[useGithubStarPrompt] eligibility check failed', error);
    }
    if (evaluation !== evaluationRef.current) return;
    setVisible(eligible && !suppressedRef.current);
  }, []);

  const resolve = useCallback(async (persist: () => Promise<void>) => {
    setVisible(false);
    try {
      await persist();
    } catch (error) {
      if (__DEV__) console.warn('[useGithubStarPrompt] could not save response', error);
    }
  }, []);

  const starOnGithub = useCallback(async () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      // openExternalLink alerts on failure; the card stays so it can be retried.
      if (await openExternalLink(OPEN_NOTES_LINKS.github, 'GithubStarCard')) {
        await resolve(markGithubStarDone);
      }
    } finally {
      actionInFlightRef.current = false;
    }
  }, [resolve]);

  const alreadyStarred = useCallback(() => resolve(markGithubStarDone), [resolve]);
  const notNow = useCallback(() => resolve(dismissGithubStarPrompt), [resolve]);

  return { visible, evaluate, starOnGithub, alreadyStarred, notNow };
}
