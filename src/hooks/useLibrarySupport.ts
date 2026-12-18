import { useCallback, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { OPEN_NOTES_LINKS, openExternalLink } from '../services/externalLinks';
import { t } from '../i18n';
import {
  requestManualReview,
  requestReviewAfterPositiveMoment,
} from '../services/reviewPromptService';
import {
  claimCommunityPrompt,
  resolveCommunityPrompt,
} from '../services/lifecycleService';
import { recordPromptActivity } from '../services/promptActivityService';

interface LibrarySupportOptions {
  canShowAutomaticPrompt: boolean;
  onClose: () => void;
  onShowCommunity: () => void;
  /** Runs after the community and review prompts had their turn, on every pass. */
  onAutomaticPromptsSettled: () => Promise<void>;
}

export function useLibrarySupport({
  canShowAutomaticPrompt,
  onClose,
  onShowCommunity,
  onAutomaticPromptsSettled,
}: LibrarySupportOptions) {
  const actionInFlightRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      if (!canShowAutomaticPrompt) {
        return () => {
          active = false;
        };
      }

      void (async () => {
        try {
          if (await claimCommunityPrompt()) {
            await recordPromptActivity('communityInvite');
            // Settle first: showing the sheet ends this pass, and the library
            // cards must already know the invite owns today.
            await onAutomaticPromptsSettled();
            if (active) onShowCommunity();
            return;
          }
          if (active) await requestReviewAfterPositiveMoment();
        } catch (error) {
          if (__DEV__) console.warn('[useLibrarySupport] prompt failed', error);
        }
        if (active) await onAutomaticPromptsSettled();
      })();

      return () => {
        active = false;
      };
    }, [canShowAutomaticPrompt, onShowCommunity, onAutomaticPromptsSettled]),
  );

  const dismissCommunity = useCallback(async () => {
    onClose();
    // Dismissal counts on its own day too (the sheet may have been shown before midnight).
    void recordPromptActivity('communityInvite');
    try {
      await resolveCommunityPrompt('dismissed');
    } catch (error) {
      if (__DEV__) console.warn('[useLibrarySupport] dismissal failed', error);
    }
  }, [onClose]);

  const joinCommunity = useCallback(async () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      const opened = await openExternalLink(
        OPEN_NOTES_LINKS.community,
        'useLibrarySupport',
      );
      if (!opened) return;
      await resolveCommunityPrompt('joined');
      onClose();
    } catch (error) {
      if (__DEV__) console.warn('[useLibrarySupport] join failed', error);
      Alert.alert(t.community.couldNotUpdateTitle, t.common.pleaseTryAgain);
    } finally {
      actionInFlightRef.current = false;
    }
  }, [onClose]);

  const rateOpenNotes = useCallback(async () => {
    if (actionInFlightRef.current) return;
    actionInFlightRef.current = true;
    try {
      // Play's in-app review is quota-limited and may silently show nothing,
      // so a deliberate tap on Android goes straight to the store listing.
      if (Platform.OS === 'android') {
        await openExternalLink(OPEN_NOTES_LINKS.playStore, 'useLibrarySupport');
        return;
      }
      const requested = await requestManualReview();
      if (!requested) {
        Alert.alert(
          t.community.ratingsUnavailableTitle,
          t.community.ratingsUnavailableMessage,
        );
      }
    } catch (error) {
      if (__DEV__) console.warn('[useLibrarySupport] review failed', error);
      Alert.alert(t.community.couldNotOpenRatingsTitle, t.common.pleaseTryAgainLater);
    } finally {
      actionInFlightRef.current = false;
    }
  }, []);

  return { dismissCommunity, joinCommunity, rateOpenNotes };
}
