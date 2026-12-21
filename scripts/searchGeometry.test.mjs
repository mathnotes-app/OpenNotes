import assert from 'node:assert/strict';
import test from 'node:test';

import {
  inkWordsToPage,
  pdfWordsToPage,
  readNativePdfPage,
  readNativeWords,
  textBoxWordsToPage,
  wordsToText,
} from '../src/search/pageGeometry.ts';

const page = { width: 820, height: 1061 };

test('native word lists are validated before use', () => {
  assert.deepEqual(readNativeWords([
    { text: ' limit ', x: 0.1, y: 0.2, width: 0.1, height: 0.05 },
    { text: '', x: 0, y: 0, width: 1, height: 1 },
    { text: 'nan', x: Number.NaN, y: 0, width: 1, height: 1 },
    { text: 'negative', x: 0, y: 0, width: -1, height: 1 },
    null,
  ]), [{ text: 'limit', x: 0.1, y: 0.2, width: 0.1, height: 0.05 }]);
  assert.throws(() => readNativeWords(null), /no word list/);
  assert.throws(() => readNativePdfPage({ width: 0, height: 10, words: [] }), /no size/);
});

test('handwriting boxes scale from the rendered page image', () => {
  const [word] = inkWordsToPage([{ text: 'x', x: 0.5, y: 0.25, width: 0.1, height: 0.02 }], page);
  assert.deepEqual(word, { text: 'x', x: 410, y: 265.25, width: 82, height: 21.22, source: 'ink' });
});

test('PDF boxes follow the aspect-fit, centered page placement', () => {
  // A landscape page is fitted to the width and centered vertically.
  const landscape = readNativePdfPage({ width: 842, height: 595, words: [{ text: 'Title', x: 0, y: 0, width: 0.5, height: 0.1 }] });
  const [word] = pdfWordsToPage(landscape, page);
  const scale = 820 / 842;
  assert.equal(word.x, 0);
  assert.ok(Math.abs(word.y - (1061 - 595 * scale) / 2) < 1e-9);
  assert.ok(Math.abs(word.width - 410) < 1e-9);
  assert.ok(Math.abs(word.height - 59.5 * scale) < 1e-9);
  assert.equal(word.source, 'pdf');
  // A US Letter page is fitted to the height and centered horizontally.
  const letter = readNativePdfPage({ width: 612, height: 792, words: [{ text: 'a', x: 0, y: 1, width: 0, height: 0 }] });
  const [corner] = pdfWordsToPage(letter, page);
  assert.ok(Math.abs(corner.x - (820 - 612 * 1061 / 792) / 2) < 1e-9);
  assert.ok(Math.abs(corner.y - 1061) < 1e-9);
});

test('text box words are offset by their box and grouped by it', () => {
  const words = textBoxWordsToPage([{ text: 'hi', x: 8, y: 8, width: 20, height: 22.5 }], { id: 'tb', x: 100, y: 200 });
  assert.deepEqual(words, [{ text: 'hi', x: 108, y: 208, width: 20, height: 22.5, source: 'text', group: 'tb' }]);
});

test('recognized words read back as lines of text', () => {
  const word = (text, x, y, height = 20) => ({ text, x, y, width: 30, height });
  assert.equal(wordsToText([
    word('world', 60, 2), word('second', 0, 40), word('Hello', 0, 0), word('line', 70, 44, 14),
  ]), 'Hello world\nsecond line');
  assert.equal(wordsToText([word('积分', 40, 0), word('微', 0, 1)]), '微积分');
  assert.equal(wordsToText([]), '');
});

import { actionBarPosition, pageRectToScreen, pageSelection, sameSelection } from '../src/search/screenGeometry.ts';

const layout = { pageWidth: 820, pageHeight: 1061, contentPadding: 16 };

test('page rectangles project through the centered zoom transform', () => {
  const identity = { scale: 1, translateX: 0, translateY: 0, containerWidth: 1020, containerHeight: 800 };
  assert.deepEqual(pageRectToScreen({ x: 10, y: 20, width: 30, height: 40 }, 1, layout, identity),
    { left: 110, top: 16 + 1061 + 20, width: 30, height: 40 });
  // Scaling about the center keeps the center fixed and scales distances from it.
  const zoomed = { ...identity, scale: 2, translateX: 5, translateY: -7 };
  const rect = pageRectToScreen({ x: 410, y: 384, width: 10, height: 10 }, 0, layout, zoomed);
  assert.equal(rect.left, 510 + 5);
  assert.equal(rect.top, 400 - 7);
  assert.equal(rect.width, 20);
});

test('the action bar sits above the selection and stays on screen', () => {
  const container = { width: 400, height: 600 };
  const bar = { width: 200, height: 44 };
  assert.deepEqual(actionBarPosition({ left: 100, top: 200, width: 100, height: 50 }, bar, container), { left: 50, top: 146 });
  // No room above: below the selection.
  assert.deepEqual(actionBarPosition({ left: 0, top: 20, width: 50, height: 50 }, bar, container), { left: 8, top: 80 });
  // Taller than the screen: inside the selection's top edge.
  assert.deepEqual(actionBarPosition({ left: 300, top: 10, width: 200, height: 1000 }, bar, container), { left: 192, top: 18 });
  assert.equal(actionBarPosition({ left: 0, top: 700, width: 50, height: 50 }, bar, container), null);
});

test('selection events become selections on a known page, or none', () => {
  const ids = ['a', 'b', 'c'];
  const bounds = { x: 10, y: 200, width: 30, height: 40 };
  assert.deepEqual(pageSelection(ids, 'b', 2, bounds), { count: 2, pageIndex: 1, bounds });
  assert.equal(pageSelection(ids, 'b', 0, null), null, 'a cleared selection');
  assert.equal(pageSelection(ids, 'z', 2, bounds), null, 'a page that is gone');
  assert.equal(pageSelection(ids, 'a', 1, { ...bounds, width: 0 }), null);
  assert.equal(pageSelection(ids, 'a', 1, { ...bounds, y: Number.NaN }), null);
});

test('a re-sent selection is the same selection; a moved or resized one is not', () => {
  const selection = { count: 2, pageIndex: 1, bounds: { x: 10, y: 200, width: 30, height: 40 } };
  assert.equal(sameSelection(selection, { ...selection, bounds: { ...selection.bounds } }), true);
  assert.equal(sameSelection(null, null), true);
  assert.equal(sameSelection(selection, null), false);
  assert.equal(sameSelection(selection, { ...selection, count: 3 }), false);
  assert.equal(sameSelection(selection, { ...selection, bounds: { ...selection.bounds, x: 11 } }), false);
});

import { recognitionImageOptions } from '../src/search/selectionImageOptions.ts';

test('the recognition image frames the selection with a margin of twice its height', () => {
  assert.deepEqual(recognitionImageOptions(50), { scale: 2, padding: 100, background: '#FFFFFF' });
  assert.equal(recognitionImageOptions(2).padding, 24, 'a thin selection keeps a usable margin');
  assert.equal(recognitionImageOptions(4000).padding, 512, 'the engine caps padding at 512 points');
  assert.equal(recognitionImageOptions(Number.NaN).padding, 24);
  assert.equal(recognitionImageOptions(-5).padding, 24);
});
