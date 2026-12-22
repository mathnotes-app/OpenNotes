/**
 * Which promotional card the library shows: the GitHub star request or the
 * MathNotes invitation. Both share one lifetime slot: the first card shown
 * owns it, and the other never appears on its own afterwards (both stay
 * available in the heart sheet). Pure: loads under `node --test`.
 */
import {
  isIsoDate, promoBlocker,
  type GithubStarState, type PromoEligibilityInput,
} from './githubStarPolicy.ts';

export type PromoCard = 'githubStar' | 'mathNotes';

/** Stored once the slot has been decided; `card` null means "not claimed yet". */
export interface PromoSlot {
  card: PromoCard | null;
  claimedAt: string | null;
}

export interface PromoChoiceInput {
  /** The stored slot, or the migrated one on the first run of this build. */
  slot: PromoSlot;
  star: GithubStarState;
  mathNotesDismissed: boolean;
  /** MathNotes is an iPhone and iPad app; the invitation exists only on iOS. */
  mathNotesAvailable: boolean;
  eligibility: Omit<PromoEligibilityInput, 'openDays'>;
}

export function normalizePromoSlot(value: unknown): PromoSlot | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const card = record.card === 'githubStar' || record.card === 'mathNotes' ? record.card : record.card === null ? null : undefined;
  if (card === undefined) return null;
  return { card, claimedAt: card && isIsoDate(record.claimedAt) ? record.claimedAt : null };
}

/**
 * The slot for an install that predates it. A star request that was already
 * answered (or snoozed) owns it; otherwise a MathNotes invitation that was
 * already shown or dismissed does; otherwise nothing has claimed it yet.
 */
export function legacyPromoSlot(input: {
  star: GithubStarState; mathNotesDismissed: boolean; mathNotesShownAt: string | null;
}): PromoSlot {
  if (input.star.status !== 'pending') return { card: 'githubStar', claimedAt: input.star.resolvedAt };
  if (input.mathNotesDismissed || input.mathNotesShownAt) {
    return { card: 'mathNotes', claimedAt: isIsoDate(input.mathNotesShownAt) ? input.mathNotesShownAt : null };
  }
  return { card: null, claimedAt: null };
}

function answered(card: PromoCard, input: PromoChoiceInput): boolean {
  return card === 'githubStar' ? input.star.status !== 'pending' : input.mathNotesDismissed || !input.mathNotesAvailable;
}

function eligible(card: PromoCard, input: PromoChoiceInput): boolean {
  const own = card === 'mathNotes' ? 'mathNotesInvitation' : undefined;
  return promoBlocker({ ...input.eligibility, openDays: input.star.openDays }, own) === null;
}

/**
 * The card to show now, or null. With an unclaimed slot the MathNotes
 * invitation comes first where it exists (iOS), as it did before the slot was
 * shared; the caller then records the claim.
 */
export function choosePromoCard(input: PromoChoiceInput): PromoCard | null {
  const owner = input.slot.card;
  if (owner) return !answered(owner, input) && eligible(owner, input) ? owner : null;
  const candidates: PromoCard[] = ['mathNotes', 'githubStar'];
  return candidates.find(card => !answered(card, input) && eligible(card, input)) ?? null;
}
