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

function harness({ stored } = {}) {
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

test('recording an open stores the first launch and one day per calendar day', async () => {
  const service = harness();
  const first = await service.recordGithubStarAppOpen();
  assert.equal(first.openDays.length, 1);
  assert.ok(service.state().firstOpenedAt);
  await service.recordGithubStarAppOpen();
  assert.equal(service.state().openDays.length, 1);
  service.advanceDays(1);
  assert.equal((await service.recordGithubStarAppOpen()).openDays.length, 2);
});

test('closing the card is stored as a permanent dismissal', async () => {
  const service = harness();
  await service.dismissGithubStarPrompt();
  assert.equal(service.state().status, 'dismissed');
  service.advanceDays(365);
  assert.equal((await service.recordGithubStarAppOpen()).status, 'dismissed');
});

test('a snoozed state from an earlier build is rewritten as dismissed on the next open', async () => {
  const stored = { ...policy.createGithubStarState(), status: 'snoozed', snoozedUntil: new Date(2026, 7, 1).toISOString(),
    resolvedAt: new Date(2026, 5, 1).toISOString(), firstOpenedAt: new Date(2026, 4, 1).toISOString() };
  const service = harness({ stored });
  await service.recordGithubStarAppOpen();
  assert.equal(service.state().status, 'dismissed');
  assert.equal(service.state().snoozedUntil, undefined);
});

test('unreadable stored state starts over instead of throwing', async () => {
  const service = harness({ stored: '{broken' });
  assert.equal((await service.recordGithubStarAppOpen()).status, 'pending');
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
