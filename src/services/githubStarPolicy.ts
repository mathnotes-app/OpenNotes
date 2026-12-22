/**
 * Pure rules for the library's promotional cards (the GitHub star request and
 * the MathNotes invitation). No runtime dependencies so it can load under
 * plain `node --test`.
 *
 * Calendar days are the device's local days: "the same day" means what the
 * person sees on their clock, not UTC.
 */
export const STAR_MIN_DAYS_SINCE_FIRST_LAUNCH = 7;
export const STAR_MIN_OPEN_DAYS = 3;
export const STAR_MIN_NOTE_SAVES = 5;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * pending: never answered. starred: opened GitHub from the card or the heart
 * sheet. dismissed: closed the card. Both answers are permanent: the request
 * is made once per install.
 */
export type GithubStarStatus = 'pending' | 'starred' | 'dismissed';

export interface GithubStarState {
  firstOpenedAt: string | null;
  /** Distinct local calendar days (YYYY-MM-DD) the app was opened, oldest first. */
  openDays: string[];
  status: GithubStarStatus;
  resolvedAt: string | null;
}

/** Last time each other promotion was shown or dismissed. */
export interface PromptActivity {
  mathNotesInvitation: string | null;
  communityInvite: string | null;
}

export type PromptActivitySource = keyof PromptActivity;

/** Everything a promotional card's eligibility depends on besides its own answer. */
export interface PromoEligibilityInput {
  /** Distinct local days the app was opened (from GithubStarState). */
  openDays: string[];
  now: Date;
  /** Earliest known first launch across all local records. */
  firstLaunchAt: string | null;
  noteSaves: number;
  reviewRequestedAt: string | null;
  promptActivity: PromptActivity;
}

export type PromoBlocker = 'tooNew' | 'tooFewOpenDays' | 'tooFewSaves' | 'otherPromptToday';

export function createGithubStarState(): GithubStarState {
  return { firstOpenedAt: null, openDays: [], status: 'pending', resolvedAt: null };
}

export function createPromptActivity(): PromptActivity {
  return { mathNotesInvitation: null, communityInvite: null };
}

export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Untrusted stored state to a valid one. Earlier builds could snooze the card
 * ("Not now" once); a snooze now counts as the person's answer, so it becomes
 * dismissed and the card is never asked again.
 */
export function normalizeGithubStarState(value: unknown): GithubStarState {
  const fallback = createGithubStarState();
  if (!isRecord(value)) return fallback;
  const status: GithubStarStatus = value.status === 'snoozed' ? 'dismissed' : isStatus(value.status) ? value.status : 'pending';
  return {
    firstOpenedAt: isIsoDate(value.firstOpenedAt) ? value.firstOpenedAt : null,
    openDays: normalizeOpenDays(value.openDays),
    status,
    resolvedAt: status !== 'pending' && isIsoDate(value.resolvedAt) ? value.resolvedAt : null,
  };
}

export function normalizePromptActivity(value: unknown): PromptActivity {
  if (!isRecord(value)) return createPromptActivity();
  return {
    mathNotesInvitation: isIsoDate(value.mathNotesInvitation) ? value.mathNotesInvitation : null,
    communityInvite: isIsoDate(value.communityInvite) ? value.communityInvite : null,
  };
}

/** Records an app open. Idempotent within one calendar day. */
export function recordOpenDay(state: GithubStarState, now: Date): GithubStarState {
  const today = localDayKey(now);
  const seenToday = state.openDays.includes(today);
  if (seenToday && state.firstOpenedAt) return state;
  return {
    ...state,
    firstOpenedAt: state.firstOpenedAt ?? now.toISOString(),
    openDays: seenToday ? state.openDays : [...state.openDays, today].sort().slice(-STAR_MIN_OPEN_DAYS),
  };
}

/** The close button: permanent. A request that was already answered stays as it was. */
export function dismissGithubStar(state: GithubStarState, now: Date): GithubStarState {
  if (state.status !== 'pending') return state;
  return { ...state, status: 'dismissed', resolvedAt: now.toISOString() };
}

/** Opened GitHub from the card or the heart sheet. */
export function markGithubStarred(state: GithubStarState, now: Date): GithubStarState {
  if (state.status === 'starred') return state;
  return { ...state, status: 'starred', resolvedAt: now.toISOString() };
}

/** Earliest valid timestamp of the given candidates, or null when none is valid. */
export function earliestTimestamp(...candidates: Array<string | null>): string | null {
  let earliest: string | null = null;
  for (const candidate of candidates) {
    if (!isIsoDate(candidate)) continue;
    if (earliest === null || Date.parse(candidate) < Date.parse(earliest)) earliest = candidate;
  }
  return earliest;
}

/**
 * The first rule that keeps a promotional card hidden, or null when it may be
 * shown. The MathNotes card passes its own activity source, which never
 * blocks itself; the star card has none.
 */
export function promoBlocker(input: PromoEligibilityInput, own?: 'mathNotesInvitation'): PromoBlocker | null {
  const { now } = input;
  if (!isIsoDate(input.firstLaunchAt)) return 'tooNew';
  if (now.getTime() - Date.parse(input.firstLaunchAt) < STAR_MIN_DAYS_SINCE_FIRST_LAUNCH * DAY_MS) return 'tooNew';
  if (input.openDays.length < STAR_MIN_OPEN_DAYS) return 'tooFewOpenDays';
  if (input.noteSaves < STAR_MIN_NOTE_SAVES) return 'tooFewSaves';
  const today = localDayKey(now);
  const activity = input.promptActivity;
  const otherPrompts = [
    input.reviewRequestedAt,
    own === 'mathNotesInvitation' ? null : activity.mathNotesInvitation,
    activity.communityInvite,
  ];
  if (otherPrompts.some(at => isIsoDate(at) && localDayKey(new Date(at)) === today)) return 'otherPromptToday';
  return null;
}

function normalizeOpenDays(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const days = value.filter((day): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day));
  return [...new Set(days)].sort().slice(-STAR_MIN_OPEN_DAYS);
}

function isStatus(value: unknown): value is GithubStarStatus {
  return value === 'pending' || value === 'starred' || value === 'dismissed';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
