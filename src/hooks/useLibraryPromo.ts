import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { OPEN_NOTES_LINKS, openExternalLink } from '../services/externalLinks';
import { dismissGithubStarPrompt, openGithubToStar, recordGithubStarAppOpen } from '../services/githubStarService';
import type { PromoCard } from '../services/libraryPromoPolicy';
import { dismissMathNotesInvitation, recordOpenAndChoosePromo } from '../services/libraryPromoService';

function warn(message: string, error: unknown) {
  if (__DEV__) console.warn(`[useLibraryPromo] ${message}`, error);
}

/**
 * The library's one promotional card (GitHub star or MathNotes) and its
 * actions. `evaluate` re-checks every rule; call it after the community and
 * review prompts had their turn, so their activity today is already recorded.
 */
export function useLibraryPromo() {
  const [card, setCard] = useState<PromoCard | null>(null);
  const evaluationRef = useRef(0);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      recordGithubStarAppOpen().catch(error => warn('could not record app open', error));
    });
    return () => subscription.remove();
  }, []);

  const evaluate = useCallback(async () => {
    const evaluation = ++evaluationRef.current;
    let next: PromoCard | null = null;
    try {
      next = await recordOpenAndChoosePromo(Platform.OS === 'ios');
    } catch (error) {
      // Fail closed: an unreadable state must never turn a card into a nag.
      warn('eligibility check failed', error);
    }
    if (evaluation === evaluationRef.current) setCard(next);
  }, []);

  const hide = useCallback(() => {
    // A pending evaluation must not bring the card back.
    evaluationRef.current++;
    setCard(null);
  }, []);

  // On a failed open the card stays so it can be retried.
  const starOnGithub = useCallback(async () => {
    if (await openGithubToStar('GithubStarCard')) hide();
  }, [hide]);

  const dismissStar = useCallback(async () => {
    hide();
    await dismissGithubStarPrompt().catch(error => warn('could not save the star dismissal', error));
  }, [hide]);

  const dismissMathNotes = useCallback(async () => {
    hide();
    await dismissMathNotesInvitation().catch(error => warn('could not save the MathNotes dismissal', error));
  }, [hide]);

  const openMathNotes = useCallback(async () => {
    if (await openExternalLink(OPEN_NOTES_LINKS.mathNotes, 'MathNotesInvitation')) await dismissMathNotes();
  }, [dismissMathNotes]);

  return { card, evaluate, starOnGithub, dismissStar, openMathNotes, dismissMathNotes };
}
