import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAPER_CHOICES, isDefaultPaper, parsePaperChoice } from '../src/utils/defaultPaper.ts';

test('default paper choices follow the picker order and exclude PDF', () => {
  assert.deepEqual(PAPER_CHOICES, [
    'plain-standard', 'lined-standard', 'lined-narrow', 'lined-compact', 'grid-standard', 'dotted-standard', 'graph-standard',
  ]);
  assert.deepEqual(parsePaperChoice('lined-narrow'), { type: 'lined', lineSpacing: 'narrow' });
});

test('only known paper choices or "ask" are accepted from storage', () => {
  assert.ok(isDefaultPaper('ask'));
  assert.ok(isDefaultPaper('graph-standard'));
  for (const value of ['pdf-standard', 'lined-custom-30', 'lined', '', null, 3]) assert.equal(isDefaultPaper(value), false, String(value));
});
