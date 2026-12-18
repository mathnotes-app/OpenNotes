import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePageNumber, scrubFraction, scrubPageIndex } from '../src/utils/pageNavigation.ts';

test('typed page numbers map to zero-based indexes within the note', () => {
  assert.equal(parsePageNumber('1', 12), 0);
  assert.equal(parsePageNumber('12', 12), 11);
  assert.equal(parsePageNumber(' 7 ', 12), 6);
});

test('out-of-range and malformed page numbers are rejected', () => {
  for (const value of ['', ' ', '0', '00', '13', '500', '-2', '+5', '3.5', 'abc', '5a', '1e3', '0x5', '\u0665', '99999999999999999999']) {
    assert.equal(parsePageNumber(value, 12), null, value);
  }
});

test('the page limit follows the live page count, including pages added later', () => {
  assert.equal(parsePageNumber('101', 100), null);
  assert.equal(parsePageNumber('101', 101), 100);
  assert.equal(parsePageNumber('1', 0), null);
});

test('scrubbing maps the track to the first through last page', () => {
  assert.equal(scrubPageIndex(0, 300, 10), 0);
  assert.equal(scrubPageIndex(300, 300, 10), 9);
  assert.equal(scrubPageIndex(150, 300, 11), 5);
  assert.equal(scrubPageIndex(-40, 300, 10), 0);
  assert.equal(scrubPageIndex(900, 300, 10), 9);
});

test('scrubbing a single page or an unmeasured track stays on the first page', () => {
  assert.equal(scrubPageIndex(200, 300, 1), 0);
  assert.equal(scrubPageIndex(200, 0, 10), 0);
  assert.equal(scrubPageIndex(Number.NaN, 300, 10), 0);
  assert.equal(scrubFraction(0, 1), 0);
});

test('scrubber position round-trips through the page index', () => {
  for (let page = 0; page < 25; page += 1) {
    assert.equal(scrubPageIndex(scrubFraction(page, 25) * 480, 480, 25), page);
  }
});
