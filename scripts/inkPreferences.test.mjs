import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PAGE_DIRECTION, DEFAULT_SMOOTHING, parsePageDirection, parseSmoothingLevel } from '../src/utils/inkPreferences.ts';

test('defaults keep the engine behavior existing notes were drawn with', () => {
  assert.equal(DEFAULT_SMOOTHING, 'low');
  assert.equal(DEFAULT_PAGE_DIRECTION, 'vertical');
});

test('accepts every stored smoothing level and rejects anything else', () => {
  for (const level of ['off', 'low', 'medium', 'high']) assert.equal(parseSmoothingLevel(level), level);
  for (const value of [undefined, null, '', 'LOW', 'max', 2, {}]) assert.equal(parseSmoothingLevel(value), null);
});

test('accepts both page directions and rejects anything else', () => {
  assert.equal(parsePageDirection('vertical'), 'vertical');
  assert.equal(parsePageDirection('horizontal'), 'horizontal');
  for (const value of [undefined, 'Horizontal', 'sideways', 1]) assert.equal(parsePageDirection(value), null);
});
