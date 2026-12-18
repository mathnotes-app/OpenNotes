import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STAR_MIN_DAYS_SINCE_FIRST_LAUNCH,
  STAR_MIN_NOTE_SAVES,
  STAR_MIN_OPEN_DAYS,
  STAR_SNOOZE_DAYS,
  createGithubStarState,
  createPromptActivity,
  dismissGithubStar,
  earliestTimestamp,
  githubStarBlocker,
  isGithubStarEligible,
  localDayKey,
  markGithubStarred,
  normalizeGithubStarState,
  normalizePromptActivity,
  recordOpenDay,
} from '../src/services/githubStarPolicy.ts';

const DAY = 24 * 60 * 60 * 1000;
// Local-time constructors keep calendar-day assertions independent of TZ.
const now = new Date(2026, 5, 20, 15, 0, 0);
const daysAgo = days => new Date(now.getTime() - days * DAY);

function openedOn(...dates) {
  return dates.reduce((state, date) => recordOpenDay(state, date), createGithubStarState());
}

function eligibleInput(overrides = {}) {
  const state = openedOn(daysAgo(10), daysAgo(5), daysAgo(1));
  return {
    state,
    now,
    firstLaunchAt: state.firstOpenedAt,
    noteSaves: STAR_MIN_NOTE_SAVES,
    reviewRequestedAt: daysAgo(30).toISOString(),
    promptActivity: {
      mathNotesInvitation: daysAgo(20).toISOString(),
      communityInvite: daysAgo(2).toISOString(),
    },
    ...overrides,
  };
}

test('a seasoned, unanswered install is eligible', () => {
  assert.equal(githubStarBlocker(eligibleInput()), null);
  assert.equal(isGithubStarEligible(eligibleInput()), true);
});

test('requires at least seven days since the first launch', () => {
  const justUnder = daysAgo(STAR_MIN_DAYS_SINCE_FIRST_LAUNCH).getTime() + 60 * 1000;
  assert.equal(githubStarBlocker(eligibleInput({ firstLaunchAt: new Date(justUnder).toISOString() })), 'tooNew');
  assert.equal(githubStarBlocker(eligibleInput({ firstLaunchAt: daysAgo(STAR_MIN_DAYS_SINCE_FIRST_LAUNCH).toISOString() })), null);
  assert.equal(githubStarBlocker(eligibleInput({ firstLaunchAt: null })), 'tooNew');
  assert.equal(githubStarBlocker(eligibleInput({ firstLaunchAt: 'not a date' })), 'tooNew');
});

test('the earliest known first launch wins', () => {
  assert.equal(earliestTimestamp(daysAgo(2).toISOString(), daysAgo(9).toISOString()), daysAgo(9).toISOString());
  assert.equal(earliestTimestamp(null, daysAgo(3).toISOString()), daysAgo(3).toISOString());
  assert.equal(earliestTimestamp(null, 'garbage'), null);
});

test('requires opens on three distinct calendar days', () => {
  const sameDayTwice = openedOn(daysAgo(10), new Date(daysAgo(10).getTime() + 60 * 60 * 1000), daysAgo(1));
  assert.equal(sameDayTwice.openDays.length, STAR_MIN_OPEN_DAYS - 1);
  assert.equal(githubStarBlocker(eligibleInput({ state: sameDayTwice, firstLaunchAt: daysAgo(10).toISOString() })), 'tooFewOpenDays');
});

test('requires five note saves', () => {
  assert.equal(githubStarBlocker(eligibleInput({ noteSaves: STAR_MIN_NOTE_SAVES - 1 })), 'tooFewSaves');
  assert.equal(githubStarBlocker(eligibleInput({ noteSaves: STAR_MIN_NOTE_SAVES })), null);
});

test('stays hidden on a day the App Store review prompt was requested', () => {
  const earlierToday = new Date(2026, 5, 20, 0, 5).toISOString();
  assert.equal(githubStarBlocker(eligibleInput({ reviewRequestedAt: earlierToday })), 'otherPromptToday');
  const lateYesterday = new Date(2026, 5, 19, 23, 55).toISOString();
  assert.equal(githubStarBlocker(eligibleInput({ reviewRequestedAt: lateYesterday })), null);
});

test('stays hidden on a day the MathNotes invitation was shown or dismissed', () => {
  const activity = { ...createPromptActivity(), mathNotesInvitation: new Date(2026, 5, 20, 9).toISOString() };
  assert.equal(githubStarBlocker(eligibleInput({ promptActivity: activity })), 'otherPromptToday');
});

test('stays hidden on a day the community invite was shown or dismissed', () => {
  const activity = { ...createPromptActivity(), communityInvite: new Date(2026, 5, 20, 8).toISOString() };
  assert.equal(githubStarBlocker(eligibleInput({ promptActivity: activity })), 'otherPromptToday');
});

test('starred is permanent from the card, Settings, or "Already starred"', () => {
  const starred = markGithubStarred(eligibleInput().state, now);
  assert.equal(starred.status, 'starred');
  assert.equal(githubStarBlocker(eligibleInput({ state: starred })), 'resolved');
  assert.equal(dismissGithubStar(starred, now), starred);
  assert.equal(markGithubStarred(starred, now), starred);
});

test('first "Not now" snoozes for 60 days, then the card may return', () => {
  const snoozed = dismissGithubStar(eligibleInput().state, now);
  assert.equal(snoozed.status, 'snoozed');
  assert.equal(Date.parse(snoozed.snoozedUntil) - now.getTime(), STAR_SNOOZE_DAYS * DAY);
  assert.equal(githubStarBlocker(eligibleInput({ state: snoozed })), 'snoozed');
  const beforeEnd = new Date(Date.parse(snoozed.snoozedUntil) - 1000);
  assert.equal(githubStarBlocker(eligibleInput({ state: snoozed, now: beforeEnd })), 'snoozed');
  const afterEnd = new Date(Date.parse(snoozed.snoozedUntil) + 1000);
  assert.equal(githubStarBlocker(eligibleInput({ state: snoozed, now: afterEnd })), null);
});

test('second "Not now" is permanent, including after the snooze ends', () => {
  const snoozed = dismissGithubStar(eligibleInput().state, now);
  const afterEnd = new Date(Date.parse(snoozed.snoozedUntil) + DAY);
  const dismissed = dismissGithubStar(snoozed, afterEnd);
  assert.equal(dismissed.status, 'dismissed');
  assert.equal(dismissed.snoozedUntil, null);
  assert.equal(githubStarBlocker(eligibleInput({ state: dismissed, now: new Date(afterEnd.getTime() + 400 * DAY) })), 'resolved');
  assert.equal(dismissGithubStar(dismissed, afterEnd), dismissed);
});

test('"Already starred" after a snooze resolves as starred', () => {
  const snoozed = dismissGithubStar(eligibleInput().state, now);
  const starred = markGithubStarred(snoozed, now);
  assert.equal(starred.status, 'starred');
  assert.equal(starred.snoozedUntil, null);
});

test('opening the app is idempotent within a calendar day and keeps the first launch', () => {
  const first = recordOpenDay(createGithubStarState(), daysAgo(3));
  assert.equal(first.firstOpenedAt, daysAgo(3).toISOString());
  assert.deepEqual(first.openDays, [localDayKey(daysAgo(3))]);
  const again = recordOpenDay(first, new Date(daysAgo(3).getTime() + 60 * 1000));
  assert.equal(again, first);
  const later = recordOpenDay(first, now);
  assert.equal(later.firstOpenedAt, first.firstOpenedAt);
  assert.deepEqual(later.openDays, [localDayKey(daysAgo(3)), localDayKey(now)]);
});

test('open days are capped to the threshold without losing eligibility', () => {
  const state = openedOn(daysAgo(9), daysAgo(8), daysAgo(7), daysAgo(6), daysAgo(5));
  assert.equal(state.openDays.length, STAR_MIN_OPEN_DAYS);
  assert.deepEqual(state.openDays, [localDayKey(daysAgo(7)), localDayKey(daysAgo(6)), localDayKey(daysAgo(5))]);
});

test('local day keys follow the device calendar', () => {
  assert.equal(localDayKey(new Date(2026, 0, 5, 0, 0)), '2026-01-05');
  assert.equal(localDayKey(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
});

test('corrupt or partial stored state normalizes conservatively', () => {
  assert.deepEqual(normalizeGithubStarState(null), createGithubStarState());
  assert.deepEqual(normalizeGithubStarState('nope'), createGithubStarState());
  const normalized = normalizeGithubStarState({
    firstOpenedAt: 'bad', openDays: ['2026-01-01', '2026-01-01', 7, 'x', '2026-01-02'], status: 'weird',
  });
  assert.equal(normalized.firstOpenedAt, null);
  assert.deepEqual(normalized.openDays, ['2026-01-01', '2026-01-02']);
  assert.equal(normalized.status, 'pending');
  // A snooze without an end date falls back to pending so it can still be snoozed once.
  assert.equal(normalizeGithubStarState({ status: 'snoozed' }).status, 'pending');
  const snoozed = normalizeGithubStarState({ status: 'snoozed', snoozedUntil: now.toISOString() });
  assert.equal(snoozed.status, 'snoozed');
  assert.equal(normalizeGithubStarState({ status: 'starred', snoozedUntil: now.toISOString() }).snoozedUntil, null);
  assert.deepEqual(normalizePromptActivity({ mathNotesInvitation: 3, communityInvite: now.toISOString() }), {
    mathNotesInvitation: null, communityInvite: now.toISOString(),
  });
});
