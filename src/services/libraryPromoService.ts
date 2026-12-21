import AsyncStorage from '@react-native-async-storage/async-storage';
import { earliestTimestamp, localDayKey } from './githubStarPolicy';
import { recordGithubStarAppOpen } from './githubStarService';
import { choosePromoCard, legacyPromoSlot, normalizePromoSlot, type PromoCard, type PromoSlot } from './libraryPromoPolicy';
import { readRecordedFirstSeenAt } from './lifecycleService';
import { readPromptActivity, recordPromptActivity } from './promptActivityService';
import { readReviewPromptSnapshot } from './reviewPromptService';
import { createPromiseQueue } from '../utils/promiseQueue';

/** Which promotional card owns the library's one lifetime slot. */
const SLOT_KEY = '@opennotes:libraryPromoSlot:v1';
const MATHNOTES_DISMISSED_KEY = '@opennotes:mathnotes-invitation-dismissed:v1';
const queue = createPromiseQueue();

function parseStoredSlot(raw: string | null): PromoSlot | null {
  if (!raw) return null;
  try {
    return normalizePromoSlot(JSON.parse(raw));
  } catch (error) {
    if (__DEV__) console.warn('[libraryPromoService] invalid stored slot', error);
    return null;
  }
}

async function readSlotAndDismissal(): Promise<{ stored: PromoSlot | null; mathNotesDismissed: boolean }> {
  const values = new Map(await AsyncStorage.multiGet([SLOT_KEY, MATHNOTES_DISMISSED_KEY]));
  return { stored: parseStoredSlot(values.get(SLOT_KEY) ?? null), mathNotesDismissed: values.get(MATHNOTES_DISMISSED_KEY) === 'true' };
}

function sameLocalDay(at: string | null, now: Date): boolean {
  return at !== null && localDayKey(new Date(at)) === localDayKey(now);
}

/**
 * Records today's open and returns the card to show, if any. The first card
 * chosen claims the slot for good. Throws when storage cannot be read; the
 * caller then shows nothing.
 */
export async function recordOpenAndChoosePromo(mathNotesAvailable: boolean): Promise<PromoCard | null> {
  const [star, review, lifecycleFirstSeenAt, promptActivity] = await Promise.all([
    recordGithubStarAppOpen(),
    readReviewPromptSnapshot(),
    readRecordedFirstSeenAt(),
    readPromptActivity(),
  ]);
  return queue.enqueue(async () => {
    const { stored, mathNotesDismissed } = await readSlotAndDismissal();
    const slot = stored ?? legacyPromoSlot({ star, mathNotesDismissed, mathNotesShownAt: promptActivity.mathNotesInvitation });
    const now = new Date();
    const card = choosePromoCard({
      slot, star, mathNotesDismissed, mathNotesAvailable,
      eligibility: {
        now,
        firstLaunchAt: earliestTimestamp(star.firstOpenedAt, lifecycleFirstSeenAt),
        noteSaves: review.notesSaved,
        reviewRequestedAt: review.lastPromptedAt,
        promptActivity,
      },
    });
    // The slot is written before the card shows, so a crash can never let both cards appear.
    const next: PromoSlot = card && !slot.card ? { card, claimedAt: now.toISOString() } : slot;
    if (!stored || next !== slot) await AsyncStorage.setItem(SLOT_KEY, JSON.stringify(next));
    // Once per day is enough: the record only keeps other prompts off the same day.
    if (card === 'mathNotes' && !sameLocalDay(promptActivity.mathNotesInvitation, now)) {
      await recordPromptActivity('mathNotesInvitation');
    }
    return card;
  });
}

/** The MathNotes card's close button or a successful open of its link. */
export async function dismissMathNotesInvitation(): Promise<void> {
  // Dismissal counts on its own day too (the card may have been shown before midnight).
  await recordPromptActivity('mathNotesInvitation');
  await AsyncStorage.setItem(MATHNOTES_DISMISSED_KEY, 'true');
}
