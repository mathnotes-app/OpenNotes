import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as policy from '../src/services/githubStarPolicy.ts';
import { createPromiseQueue } from '../src/utils/promiseQueue.ts';

const KEY = '@opennotes:githubStarPrompt:v1';
const DAY = 24 * 60 * 60 * 1000;
const source = ts.transpileModule(
  readFileSync(new URL('../src/services/githubStarService.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

function harness({ stored, notesSaved = 10, firstSeenAt = null, reviewAt = null, activity } = {}) {
  let now = new Date(2026, 5, 20, 12).getTime();
  const values = new Map(stored ? [[KEY, typeof stored === 'string' ? stored : JSON.stringify(stored)]] : []);
  const storage = {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const exports = {};
  const opened = [];
  let linkOpens = true;
  vm.runInNewContext(source, {
    exports,
    __DEV__: false,
    Date: Clock,
    require(name) {
      if (name === '@react-native-async-storage/async-storage') return { default: storage };
      if (name === './githubStarPolicy') return policy;
      if (name === './externalLinks') {
        return { OPEN_NOTES_LINKS: { github: 'https://github.com/mathnotes-app/OpenNotes' }, openExternalLink: async url => { opened.push(url); return linkOpens; } };
      }
      if (name === './lifecycleService') return { readRecordedFirstSeenAt: async () => firstSeenAt };
      if (name === './promptActivityService') {
        return { readPromptActivity: async () => activity ?? policy.createPromptActivity() };
      }
      if (name === './reviewPromptService') {
        return { readReviewPromptSnapshot: async () => ({ notesSaved, lastPromptedAt: reviewAt }) };
      }
      if (name === '../utils/promiseQueue') return { createPromiseQueue };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return {
    ...exports,
    opened,
    failLinks() { linkOpens = false; },
    advanceDays(days) { now += days * DAY; },
    state() { return values.has(KEY) ? JSON.parse(values.get(KEY)) : null; },
  };
}

test('a brand-new install records its first open and is not eligible', async () => {
  const service = harness();
  assert.equal(await service.recordOpenAndCheckGithubStarPrompt(), false);
  assert.equal(service.state().openDays.length, 1);
  assert.ok(service.state().firstOpenedAt);
});

test('becomes eligible after a week of opens on three days with enough saves', async () => {
  const service = harness();
  await service.recordGithubStarAppOpen();
  service.advanceDays(3);
  await service.recordGithubStarAppOpen();
  service.advanceDays(4);
  assert.equal(await service.recordOpenAndCheckGithubStarPrompt(), true);
});

test('an older lifecycle first-seen date counts toward the week', async () => {
  const days = [-3, -2, -1].map(offset => policy.localDayKey(new Date(2026, 5, 20 + offset)));
  const stored = { ...policy.createGithubStarState(), firstOpenedAt: new Date(2026, 5, 17).toISOString(), openDays: days };
  assert.equal(await harness({ stored }).recordOpenAndCheckGithubStarPrompt(), false);
  const firstSeenAt = new Date(2026, 4, 1).toISOString();
  assert.equal(await harness({ stored, firstSeenAt }).recordOpenAndCheckGithubStarPrompt(), true);
});

test('note saves come from the shared review counter', async () => {
  const stored = { ...policy.createGithubStarState(), firstOpenedAt: new Date(2026, 4, 1).toISOString(),
    openDays: ['2026-06-01', '2026-06-02', '2026-06-03'] };
  assert.equal(await harness({ stored, notesSaved: 4 }).recordOpenAndCheckGithubStarPrompt(), false);
  assert.equal(await harness({ stored, notesSaved: 5 }).recordOpenAndCheckGithubStarPrompt(), true);
});

test('a review prompt requested today blocks the card', async () => {
  const stored = { ...policy.createGithubStarState(), firstOpenedAt: new Date(2026, 4, 1).toISOString(),
    openDays: ['2026-06-01', '2026-06-02', '2026-06-03'] };
  const reviewAt = new Date(2026, 5, 20, 9).toISOString();
  assert.equal(await harness({ stored, reviewAt }).recordOpenAndCheckGithubStarPrompt(), false);
});

test('"Not now" persists a snooze, then a permanent dismissal', async () => {
  const stored = { ...policy.createGithubStarState(), firstOpenedAt: new Date(2026, 4, 1).toISOString(),
    openDays: ['2026-06-01', '2026-06-02', '2026-06-03'] };
  const service = harness({ stored });
  await service.dismissGithubStarPrompt();
  assert.equal(service.state().status, 'snoozed');
  assert.equal(await service.recordOpenAndCheckGithubStarPrompt(), false);
  service.advanceDays(61);
  assert.equal(await service.recordOpenAndCheckGithubStarPrompt(), true);
  await service.dismissGithubStarPrompt();
  assert.equal(service.state().status, 'dismissed');
  service.advanceDays(365);
  assert.equal(await service.recordOpenAndCheckGithubStarPrompt(), false);
});

test('starring persists and ends the prompt', async () => {
  const stored = { ...policy.createGithubStarState(), firstOpenedAt: new Date(2026, 4, 1).toISOString(),
    openDays: ['2026-06-01', '2026-06-02', '2026-06-03'] };
  const service = harness({ stored });
  await service.markGithubStarDone();
  assert.equal(service.state().status, 'starred');
  assert.equal(await service.recordOpenAndCheckGithubStarPrompt(), false);
});

test('unreadable stored state starts over instead of throwing', async () => {
  const service = harness({ stored: '{broken' });
  assert.equal(await service.recordOpenAndCheckGithubStarPrompt(), false);
  assert.equal(service.state().status, 'pending');
});

test('opening GitHub marks the prompt starred only when the link opens', async () => {
  const failing = harness();
  failing.failLinks();
  assert.equal(await failing.openGithubToStar('test'), false);
  assert.equal(failing.state(), null);

  const service = harness();
  assert.equal(await service.openGithubToStar('test'), true);
  assert.deepEqual(service.opened, ['https://github.com/mathnotes-app/OpenNotes']);
  assert.equal(service.state().status, 'starred');
});
