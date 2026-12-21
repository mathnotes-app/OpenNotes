import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as policy from '../src/services/githubStarPolicy.ts';
import {
  choosePromoCard, legacyPromoSlot, normalizePromoSlot,
} from '../src/services/libraryPromoPolicy.ts';
import * as promoPolicy from '../src/services/libraryPromoPolicy.ts';
import { createPromiseQueue } from '../src/utils/promiseQueue.ts';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date(2026, 5, 20, 15, 0, 0);
const daysAgo = days => new Date(now.getTime() - days * DAY);

function seasonedStar(overrides = {}) {
  const state = [daysAgo(10), daysAgo(5), daysAgo(1)].reduce((s, d) => policy.recordOpenDay(s, d), policy.createGithubStarState());
  return { ...state, ...overrides };
}

function input(overrides = {}) {
  const star = overrides.star ?? seasonedStar();
  return {
    slot: { card: null, claimedAt: null },
    star,
    mathNotesDismissed: false,
    mathNotesAvailable: true,
    eligibility: {
      now,
      firstLaunchAt: star.firstOpenedAt,
      noteSaves: policy.STAR_MIN_NOTE_SAVES,
      reviewRequestedAt: null,
      promptActivity: policy.createPromptActivity(),
    },
    ...overrides,
  };
}

test('the MathNotes card has the star card eligibility: nothing for a new install', () => {
  const fresh = policy.recordOpenDay(policy.createGithubStarState(), now);
  assert.equal(choosePromoCard(input({ star: fresh, eligibility: { ...input().eligibility, firstLaunchAt: fresh.firstOpenedAt } })), null);
  const fewSaves = input();
  fewSaves.eligibility = { ...fewSaves.eligibility, noteSaves: policy.STAR_MIN_NOTE_SAVES - 1 };
  assert.equal(choosePromoCard(fewSaves), null);
  const twoDays = seasonedStar({ openDays: seasonedStar().openDays.slice(1) });
  assert.equal(choosePromoCard(input({ star: twoDays })), null);
});

test('neither card shows on a day with another prompt', () => {
  const reviewed = input();
  reviewed.eligibility = { ...reviewed.eligibility, reviewRequestedAt: new Date(2026, 5, 20, 8).toISOString() };
  assert.equal(choosePromoCard(reviewed), null);
  const community = input({ mathNotesAvailable: false });
  community.eligibility = { ...community.eligibility,
    promptActivity: { ...policy.createPromptActivity(), communityInvite: new Date(2026, 5, 20, 8).toISOString() } };
  assert.equal(choosePromoCard(community), null);
});

test('with an unclaimed slot, MathNotes comes first on iOS and the star elsewhere', () => {
  assert.equal(choosePromoCard(input()), 'mathNotes');
  assert.equal(choosePromoCard(input({ mathNotesAvailable: false })), 'githubStar');
  assert.equal(choosePromoCard(input({ mathNotesDismissed: true })), 'githubStar');
});

test('a claimed slot keeps the other card away for good', () => {
  const mathNotesSlot = { card: 'mathNotes', claimedAt: daysAgo(3).toISOString() };
  assert.equal(choosePromoCard(input({ slot: mathNotesSlot })), 'mathNotes');
  assert.equal(choosePromoCard(input({ slot: mathNotesSlot, mathNotesDismissed: true })), null,
    'After MathNotes is dismissed the star card must never appear on its own');
  const starSlot = { card: 'githubStar', claimedAt: daysAgo(3).toISOString() };
  assert.equal(choosePromoCard(input({ slot: starSlot })), 'githubStar');
  assert.equal(choosePromoCard(input({ slot: starSlot, star: seasonedStar({ status: 'dismissed' }) })), null,
    'After the star card is closed the MathNotes card must never appear on its own');
});

test('the owner of the slot still follows the daily rules, ignoring only its own activity', () => {
  const slot = { card: 'mathNotes', claimedAt: daysAgo(3).toISOString() };
  const shownToday = input({ slot });
  shownToday.eligibility = { ...shownToday.eligibility,
    promptActivity: { ...policy.createPromptActivity(), mathNotesInvitation: new Date(2026, 5, 20, 9).toISOString() } };
  assert.equal(choosePromoCard(shownToday), 'mathNotes');
  const reviewed = input({ slot });
  reviewed.eligibility = { ...reviewed.eligibility, reviewRequestedAt: new Date(2026, 5, 20, 8).toISOString() };
  assert.equal(choosePromoCard(reviewed), null);
});

test('existing installs migrate to the card they already saw', () => {
  const pending = seasonedStar();
  assert.deepEqual(legacyPromoSlot({ star: pending, mathNotesDismissed: false, mathNotesShownAt: null }), { card: null, claimedAt: null });
  const answered = seasonedStar({ status: 'dismissed', resolvedAt: daysAgo(4).toISOString() });
  assert.deepEqual(legacyPromoSlot({ star: answered, mathNotesDismissed: true, mathNotesShownAt: daysAgo(9).toISOString() }),
    { card: 'githubStar', claimedAt: daysAgo(4).toISOString() });
  assert.deepEqual(legacyPromoSlot({ star: pending, mathNotesDismissed: false, mathNotesShownAt: daysAgo(9).toISOString() }),
    { card: 'mathNotes', claimedAt: daysAgo(9).toISOString() });
  assert.deepEqual(legacyPromoSlot({ star: pending, mathNotesDismissed: true, mathNotesShownAt: null }),
    { card: 'mathNotes', claimedAt: null });
});

test('stored slots are validated', () => {
  assert.equal(normalizePromoSlot(null), null);
  assert.equal(normalizePromoSlot('mathNotes'), null);
  assert.equal(normalizePromoSlot({ card: 'other' }), null);
  assert.deepEqual(normalizePromoSlot({ card: null, claimedAt: 'x' }), { card: null, claimedAt: null });
  assert.deepEqual(normalizePromoSlot({ card: 'githubStar', claimedAt: now.toISOString() }), { card: 'githubStar', claimedAt: now.toISOString() });
});

// Service: storage, claiming and migration together.
const STAR_KEY = '@opennotes:githubStarPrompt:v1';
const SLOT_KEY = '@opennotes:libraryPromoSlot:v1';
const MATHNOTES_KEY = '@opennotes:mathnotes-invitation-dismissed:v1';
const compile = path => ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const serviceSource = compile('../src/services/libraryPromoService.ts');
const starSource = compile('../src/services/githubStarService.ts');

function harness({ values = {}, notesSaved = 10, firstSeenAt = daysAgo(30).toISOString(), reviewAt = null, activity } = {}) {
  let clock = now.getTime();
  const store = new Map(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)]));
  const storage = {
    async getItem(key) { return store.get(key) ?? null; },
    async multiGet(keys) { return keys.map(key => [key, store.get(key) ?? null]); },
    async setItem(key, value) { store.set(key, value); },
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])); }
    static now() { return clock; }
  }
  const recorded = [];
  const promptActivity = { ...policy.createPromptActivity(), ...activity };
  const load = (source, modules) => {
    const exports = {};
    vm.runInNewContext(source, {
      exports, __DEV__: false, Date: Clock,
      require(name) {
        if (name === '@react-native-async-storage/async-storage') return { default: storage };
        if (name in modules) return modules[name];
        throw new Error(`Unexpected import: ${name}`);
      },
    });
    return exports;
  };
  const star = load(starSource, {
    './githubStarPolicy': policy,
    './externalLinks': { OPEN_NOTES_LINKS: {}, openExternalLink: async () => true },
    '../utils/promiseQueue': { createPromiseQueue },
  });
  const service = load(serviceSource, {
    './githubStarPolicy': policy,
    './githubStarService': star,
    './libraryPromoPolicy': promoPolicy,
    './lifecycleService': { readRecordedFirstSeenAt: async () => firstSeenAt },
    './promptActivityService': {
      readPromptActivity: async () => ({ ...promptActivity }),
      recordPromptActivity: async source => { recorded.push(source); promptActivity[source] = new Date(clock).toISOString(); },
    },
    './reviewPromptService': { readReviewPromptSnapshot: async () => ({ notesSaved, lastPromptedAt: reviewAt }) },
    '../utils/promiseQueue': { createPromiseQueue },
  });
  return {
    ...service, star, recorded,
    advanceDays(days) { clock += days * DAY; },
    value(key) { return store.has(key) ? JSON.parse(store.get(key)) : null; },
  };
}

const seasonedValues = () => ({ [STAR_KEY]: seasonedStar({ firstOpenedAt: daysAgo(30).toISOString() }) });

test('the first card shown claims the slot and records its activity', async () => {
  const service = harness({ values: seasonedValues() });
  assert.equal(await service.recordOpenAndChoosePromo(true), 'mathNotes');
  assert.equal(service.value(SLOT_KEY).card, 'mathNotes');
  assert.deepEqual(service.recorded, ['mathNotesInvitation']);
  await service.dismissMathNotesInvitation();
  assert.equal(service.value(MATHNOTES_KEY), true);
  service.advanceDays(10);
  assert.equal(await service.recordOpenAndChoosePromo(true), null, 'The star card never follows a dismissed MathNotes card');
});

test('on Android the star card claims the slot; closing it ends both cards', async () => {
  const service = harness({ values: seasonedValues() });
  assert.equal(await service.recordOpenAndChoosePromo(false), 'githubStar');
  assert.equal(service.value(SLOT_KEY).card, 'githubStar');
  await service.star.dismissGithubStarPrompt();
  service.advanceDays(30);
  assert.equal(await service.recordOpenAndChoosePromo(true), null);
});

test('an ineligible install records an unclaimed slot and shows nothing', async () => {
  const service = harness({ notesSaved: 1, values: seasonedValues() });
  assert.equal(await service.recordOpenAndChoosePromo(true), null);
  assert.deepEqual(service.value(SLOT_KEY), { card: null, claimedAt: null });
  assert.deepEqual(service.recorded, []);
});

test('starring from the heart sheet before any card leaves MathNotes eligible', async () => {
  const service = harness({ notesSaved: 1, values: seasonedValues() });
  await service.recordOpenAndChoosePromo(true);
  await service.star.openGithubToStar('test');
  const later = harness({ values: { ...seasonedValues(), [SLOT_KEY]: service.value(SLOT_KEY),
    [STAR_KEY]: service.value(STAR_KEY) } });
  assert.equal(await later.recordOpenAndChoosePromo(true), 'mathNotes');
});

test('an install that already dismissed MathNotes never gets the star card', async () => {
  const service = harness({ values: { ...seasonedValues(), [MATHNOTES_KEY]: 'true' },
    activity: { mathNotesInvitation: daysAgo(40).toISOString() } });
  assert.equal(await service.recordOpenAndChoosePromo(true), null);
  assert.equal(service.value(SLOT_KEY).card, 'mathNotes');
});

test('an install that snoozed the star card in an earlier build is never asked again', async () => {
  const stored = { ...seasonedStar({ firstOpenedAt: daysAgo(30).toISOString() }), status: 'snoozed',
    snoozedUntil: daysAgo(1).toISOString(), resolvedAt: daysAgo(61).toISOString() };
  const service = harness({ values: { [STAR_KEY]: stored } });
  assert.equal(await service.recordOpenAndChoosePromo(true), null);
  assert.equal(service.value(SLOT_KEY).card, 'githubStar');
  assert.equal(service.value(STAR_KEY).status, 'dismissed');
});
