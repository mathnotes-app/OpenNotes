/**
 * Pure rules for the "star OpenNotes on GitHub" library card. No runtime
 * dependencies so it can load under plain `node --test`.
 *
 * Calendar days are the device's local days: "the same day" means what the
 * person sees on their clock, not UTC.
 */
export const STAR_MIN_DAYS_SINCE_FIRST_LAUNCH = 7;
export const STAR_MIN_OPEN_DAYS = 3;
export const STAR_MIN_NOTE_SAVES = 5;
export const STAR_SNOOZE_DAYS = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * pending: never answered. snoozed: "Not now" once; a second "Not now" is
 * permanent. starred: opened GitHub or said it was already starred.
 * dismissed: permanently declined.
 */
export type GithubStarStatus = 'pending' | 'snoozed' | 'starred' | 'dismissed';

export interface GithubStarState {
  firstOpenedAt: string | null;
  /** Distinct local calendar days (YYYY-MM-DD) the app was opened, oldest first. */
  openDays: string[];
  status: GithubStarStatus;
  snoozedUntil: string | null;
  resolvedAt: string | null;
}

/** Last time each other promotion was shown or dismissed. */
export interface PromptActivity {
  mathNotesInvitation: string | null;
  communityInvite: string | null;
}

export type PromptActivitySource = keyof PromptActivity;

export interface GithubStarEligibilityInput {
  state: GithubStarState;
  now: Date;
  /** Earliest known first launch across all local records. */
  firstLaunchAt: string | null;
  noteSaves: number;
  reviewRequestedAt: string | null;
  promptActivity: PromptActivity;
}

export type GithubStarBlocker =
  | 'resolved'
  | 'snoozed'
  | 'tooNew'
  | 'tooFewOpenDays'
  | 'tooFewSaves'
  | 'otherPromptToday';

export function createGithubStarState(): GithubStarState {
  return {
    firstOpenedAt: null,
    openDays: [],
    status: 'pending',
    snoozedUntil: null,
    resolvedAt: null,
  };
}

export function createPromptActivity(): PromptActivity {
  return { mathNotesInvitation: null, communityInvite: null };
}

export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function normalizeGithubStarState(value: unknown): GithubStarState {
  const fallback = createGithubStarState();
  if (!isRecord(value)) return fallback;
  const status = isStatus(value.status) ? value.status : 'pending';
  const snoozedUntil = isIsoDate(value.snoozedUntil) ? value.snoozedUntil : null;
  return {
    firstOpenedAt: isIsoDate(value.firstOpenedAt) ? value.firstOpenedAt : null,
    openDays: normalizeOpenDays(value.openDays),
    // A snooze without an end date cannot be honoured; treat it as pending so
    // the next "Not now" still follows the snooze-then-permanent sequence.
    status: status === 'snoozed' && !snoozedUntil ? 'pending' : status,
    snoozedUntil: status === 'snoozed' ? snoozedUntil : null,
    resolvedAt: isIsoDate(value.resolvedAt) ? value.resolvedAt : null,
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
  const firstOpenedAt = state.firstOpenedAt ?? now.toISOString();
  if (state.openDays.includes(today) && state.firstOpenedAt) return state;
  const openDays = state.openDays.includes(today)
    ? state.openDays
    : [...state.openDays, today].sort().slice(-STAR_MIN_OPEN_DAYS);
  return { ...state, firstOpenedAt, openDays };
}

/** "Not now": the first one snoozes for 60 days, any later one is permanent. */
export function dismissGithubStar(state: GithubStarState, now: Date): GithubStarState {
  if (state.status === 'starred' || state.status === 'dismissed') return state;
  if (state.status === 'snoozed') {
    return { ...state, status: 'dismissed', snoozedUntil: null, resolvedAt: now.toISOString() };
  }
  return {
    ...state,
    status: 'snoozed',
    snoozedUntil: new Date(now.getTime() + STAR_SNOOZE_DAYS * DAY_MS).toISOString(),
    resolvedAt: now.toISOString(),
  };
}

/** Opened GitHub from the card or Settings, or "Already starred". */
export function markGithubStarred(state: GithubStarState, now: Date): GithubStarState {
  if (state.status === 'starred') return state;
  return { ...state, status: 'starred', snoozedUntil: null, resolvedAt: now.toISOString() };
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

/** The first rule that keeps the card hidden, or null when it may be shown. */
export function githubStarBlocker(input: GithubStarEligibilityInput): GithubStarBlocker | null {
  const { state, now } = input;
  if (state.status === 'starred' || state.status === 'dismissed') return 'resolved';
  if (state.status === 'snoozed' && state.snoozedUntil && now.getTime() < Date.parse(state.snoozedUntil)) {
    return 'snoozed';
  }
  if (!isIsoDate(input.firstLaunchAt)) return 'tooNew';
  if (now.getTime() - Date.parse(input.firstLaunchAt) < STAR_MIN_DAYS_SINCE_FIRST_LAUNCH * DAY_MS) {
    return 'tooNew';
  }
  if (new Set(state.openDays).size < STAR_MIN_OPEN_DAYS) return 'tooFewOpenDays';
  if (input.noteSaves < STAR_MIN_NOTE_SAVES) return 'tooFewSaves';
  const today = localDayKey(now);
  const otherPrompts = [
    input.reviewRequestedAt,
    input.promptActivity.mathNotesInvitation,
    input.promptActivity.communityInvite,
  ];
  if (otherPrompts.some(at => isIsoDate(at) && localDayKey(new Date(at)) === today)) {
    return 'otherPromptToday';
  }
  return null;
}

export function isGithubStarEligible(input: GithubStarEligibilityInput): boolean {
  return githubStarBlocker(input) === null;
}

function normalizeOpenDays(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const days = value.filter((day): day is string => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day));
  return [...new Set(days)].sort().slice(-STAR_MIN_OPEN_DAYS);
}

function isStatus(value: unknown): value is GithubStarStatus {
  return value === 'pending' || value === 'snoozed' || value === 'starred' || value === 'dismissed';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
