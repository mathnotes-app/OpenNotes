import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STAR_MIN_DAYS_SINCE_FIRST_LAUNCH,
  STAR_MIN_NOTE_SAVES,
  STAR_MIN_OPEN_DAYS,
  createGithubStarState,
  createPromptActivity,
  dismissGithubStar,
  earliestTimestamp,
  localDayKey,
  markGithubStarred,
  normalizeGithubStarState,
  normalizePromptActivity,
  promoBlocker,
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

/** The star card's daily rules for an unanswered request. */
function blocker(overrides = {}) {
  const input = eligibleInput(overrides);
  return promoBlocker({ ...input, openDays: input.state.openDays });
}

test('a seasoned, unanswered install is eligible', () => {
  assert.equal(blocker(), null);
});

test('requires at least seven days since the first launch', () => {
  const justUnder = daysAgo(STAR_MIN_DAYS_SINCE_FIRST_LAUNCH).getTime() + 60 * 1000;
  assert.equal(blocker({ firstLaunchAt: new Date(justUnder).toISOString() }), 'tooNew');
  assert.equal(blocker({ firstLaunchAt: daysAgo(STAR_MIN_DAYS_SINCE_FIRST_LAUNCH).toISOString() }), null);
  assert.equal(blocker({ firstLaunchAt: null }), 'tooNew');
  assert.equal(blocker({ firstLaunchAt: 'not a date' }), 'tooNew');
});

test('the earliest known first launch wins', () => {
  assert.equal(earliestTimestamp(daysAgo(2).toISOString(), daysAgo(9).toISOString()), daysAgo(9).toISOString());
  assert.equal(earliestTimestamp(null, daysAgo(3).toISOString()), daysAgo(3).toISOString());
  assert.equal(earliestTimestamp(null, 'garbage'), null);
});

test('requires opens on three distinct calendar days', () => {
  const sameDayTwice = openedOn(daysAgo(10), new Date(daysAgo(10).getTime() + 60 * 60 * 1000), daysAgo(1));
  assert.equal(sameDayTwice.openDays.length, STAR_MIN_OPEN_DAYS - 1);
  assert.equal(blocker({ state: sameDayTwice, firstLaunchAt: daysAgo(10).toISOString() }), 'tooFewOpenDays');
});

test('requires five note saves', () => {
  assert.equal(blocker({ noteSaves: STAR_MIN_NOTE_SAVES - 1 }), 'tooFewSaves');
  assert.equal(blocker({ noteSaves: STAR_MIN_NOTE_SAVES }), null);
});

test('stays hidden on a day the App Store review prompt was requested', () => {
  const earlierToday = new Date(2026, 5, 20, 0, 5).toISOString();
  assert.equal(blocker({ reviewRequestedAt: earlierToday }), 'otherPromptToday');
  const lateYesterday = new Date(2026, 5, 19, 23, 55).toISOString();
  assert.equal(blocker({ reviewRequestedAt: lateYesterday }), null);
});

test('stays hidden on a day the MathNotes invitation was shown or dismissed', () => {
  const activity = { ...createPromptActivity(), mathNotesInvitation: new Date(2026, 5, 20, 9).toISOString() };
  assert.equal(blocker({ promptActivity: activity }), 'otherPromptToday');
});

test('stays hidden on a day the community invite was shown or dismissed', () => {
  const activity = { ...createPromptActivity(), communityInvite: new Date(2026, 5, 20, 8).toISOString() };
  assert.equal(blocker({ promptActivity: activity }), 'otherPromptToday');
});

test('starring is permanent', () => {
  const starred = markGithubStarred(eligibleInput().state, now);
  assert.equal(starred.status, 'starred');
  assert.equal(dismissGithubStar(starred, now), starred);
  assert.equal(markGithubStarred(starred, now), starred);
});

test('closing the card is permanent: asked once per install, no snooze', () => {
  const dismissed = dismissGithubStar(eligibleInput().state, now);
  assert.equal(dismissed.status, 'dismissed');
  assert.equal(dismissed.resolvedAt, now.toISOString());
  const muchLater = new Date(now.getTime() + 800 * DAY);
  assert.equal(dismissGithubStar(dismissed, muchLater), dismissed);
});

test('a snooze stored by an earlier build becomes a permanent dismissal', () => {
  const stored = { firstOpenedAt: daysAgo(30).toISOString(), openDays: ['2026-06-01'], status: 'snoozed',
    snoozedUntil: daysAgo(-30).toISOString(), resolvedAt: daysAgo(10).toISOString() };
  const state = normalizeGithubStarState(stored);
  assert.equal(state.status, 'dismissed');
  assert.equal(state.resolvedAt, daysAgo(10).toISOString());
  assert.equal('snoozedUntil' in state, false);
  assert.equal(normalizeGithubStarState({ status: 'snoozed' }).status, 'dismissed');
  assert.equal(normalizeGithubStarState({ status: 'starred', resolvedAt: now.toISOString() }).status, 'starred');
});

test('a card never blocks itself through its own activity source', () => {
  const activity = { ...createPromptActivity(), mathNotesInvitation: new Date(2026, 5, 20, 9).toISOString() };
  const input = { ...eligibleInput({ promptActivity: activity }), openDays: eligibleInput().state.openDays };
  assert.equal(promoBlocker(input), 'otherPromptToday');
  assert.equal(promoBlocker(input, 'mathNotesInvitation'), null);
  const community = { ...createPromptActivity(), communityInvite: new Date(2026, 5, 20, 9).toISOString() };
  assert.equal(promoBlocker({ ...input, promptActivity: community }, 'mathNotesInvitation'), 'otherPromptToday');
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
  assert.equal(normalized.resolvedAt, null);
  assert.equal(normalizeGithubStarState({ status: 'pending', resolvedAt: now.toISOString() }).resolvedAt, null);
  assert.deepEqual(normalizePromptActivity({ mathNotesInvitation: 3, communityInvite: now.toISOString() }), {
    mathNotesInvitation: null, communityInvite: now.toISOString(),
  });
});
