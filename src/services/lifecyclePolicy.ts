export const COMMUNITY_NOTE_THRESHOLD = 3;

const COMMUNITY_REMINDER_DELAY_MS = 7 * 24 * 60 * 60 * 1000;

export type CommunityPromptState = 'pending' | 'reminder' | 'exhausted' | 'joined' | 'dismissed';

export interface LifecycleState {
  firstSeenAt: string;
  lastSuccessfulSaveAt: string | null;
  savedNoteIds: string[];
  communityPromptState: CommunityPromptState;
  communityHandledAt: string | null;
}

export function createLifecycleState(now: string): LifecycleState {
  return {
    firstSeenAt: now,
    lastSuccessfulSaveAt: null,
    savedNoteIds: [],
    communityPromptState: 'pending',
    communityHandledAt: null,
  };
}

export function normalizeLifecycleState(
  value: Partial<LifecycleState> | null | undefined,
  now: string,
): LifecycleState {
  const fallback = createLifecycleState(now);
  if (!value) return fallback;

  const communityPromptState =
    value.communityPromptState === 'reminder' ||
    value.communityPromptState === 'exhausted' ||
    value.communityPromptState === 'joined' ||
    value.communityPromptState === 'dismissed'
      ? value.communityPromptState
      : 'pending';

  return {
    firstSeenAt: isIsoDate(value.firstSeenAt) ? value.firstSeenAt : now,
    lastSuccessfulSaveAt: isIsoDate(value.lastSuccessfulSaveAt)
      ? value.lastSuccessfulSaveAt
      : null,
    savedNoteIds: uniqueStrings(value.savedNoteIds).slice(0, COMMUNITY_NOTE_THRESHOLD),
    communityPromptState,
    communityHandledAt: isIsoDate(value.communityHandledAt)
      ? value.communityHandledAt
      : null,
  };
}

export function recordUniqueNoteSave(
  state: LifecycleState,
  noteId: string,
  now: string,
): LifecycleState {
  const savedNoteIds = state.savedNoteIds.includes(noteId)
    ? state.savedNoteIds
    : [...state.savedNoteIds, noteId].slice(0, COMMUNITY_NOTE_THRESHOLD);

  return {
    ...state,
    lastSuccessfulSaveAt: now,
    savedNoteIds,
  };
}

export function shouldOfferCommunity(state: LifecycleState, now = Date.now()): boolean {
  if (state.savedNoteIds.length < COMMUNITY_NOTE_THRESHOLD) return false;
  if (state.communityPromptState === 'pending') return true;
  if (state.communityPromptState !== 'reminder' || !state.communityHandledAt ||
      !state.lastSuccessfulSaveAt) return false;

  const firstOffer = Date.parse(state.communityHandledAt);
  return now >= firstOffer + COMMUNITY_REMINDER_DELAY_MS &&
    Date.parse(state.lastSuccessfulSaveAt) > firstOffer;
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function uniqueStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string => typeof item === 'string'))];
}
