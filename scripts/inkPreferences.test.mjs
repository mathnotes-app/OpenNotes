import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PAGE_DIRECTION, DEFAULT_SMOOTHING, isPageDirection, isSmoothingLevel } from '../src/utils/inkPreferences.ts';

test('defaults keep the engine behavior existing notes were drawn with', () => {
  assert.equal(DEFAULT_SMOOTHING, 'low');
  assert.equal(DEFAULT_PAGE_DIRECTION, 'vertical');
});

test('accepts every stored smoothing level and rejects anything else', () => {
  for (const level of ['off', 'low', 'medium', 'high']) assert.equal(isSmoothingLevel(level), true);
  for (const value of [undefined, null, '', 'LOW', 'max', 2, {}]) assert.equal(isSmoothingLevel(value), false);
});

test('accepts both page directions and rejects anything else', () => {
  assert.equal(isPageDirection('vertical'), true);
  assert.equal(isPageDirection('horizontal'), true);
  for (const value of [undefined, 'Horizontal', 'sideways', 1]) assert.equal(isPageDirection(value), false);
});
