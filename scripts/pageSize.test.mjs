import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGACY_PAGE_SIZE, PAPER_SIZES, canChangePageSize, defaultPaperSizeForRegion, exportSheet, groupPrintPasses, pageLayout,
  pageLayoutHeight, parseNotePageSize, pdfPageSize, pdfSourceSheet, resolvePageSize, samePageSize,
} from '../src/utils/pageSize.ts';

test('paper sizes are the exact physical sheets in PDF points', () => {
  assert.deepEqual(PAPER_SIZES.letter, { kind: 'letter', widthPt: 612, heightPt: 792 });
  assert.deepEqual(PAPER_SIZES.a4, { kind: 'a4', widthPt: 595.28, heightPt: 841.89 });
});

test('the original 820 x 1061 page is the US Letter layout, and A4 is taller', () => {
  assert.deepEqual(pageLayout(PAPER_SIZES.letter), { width: 820, height: 1061 });
  assert.deepEqual(pageLayout(PAPER_SIZES.a4), { width: 820, height: 1160 });
});

test('notes saved before page sizes, and malformed values, resolve to Letter', () => {
  for (const value of [undefined, null, 'a4', {}, { kind: 'legal' }, { kind: 'pdf', widthPt: 'x', heightPt: 3 },
    { kind: 'pdf', widthPt: 0, heightPt: 792 }, { kind: 'pdf', widthPt: 612, heightPt: Infinity }]) {
    assert.deepEqual(resolvePageSize(value), LEGACY_PAGE_SIZE, JSON.stringify(value));
  }
  assert.equal(pageLayoutHeight(undefined), 1061);
});

test('stored paper kinds normalize to their canonical sizes', () => {
  assert.deepEqual(parseNotePageSize({ kind: 'a4', widthPt: 1, heightPt: 1 }), PAPER_SIZES.a4);
  assert.deepEqual(parseNotePageSize({ kind: 'pdf', widthPt: 842, heightPt: 595 }), { kind: 'pdf', widthPt: 842, heightPt: 595 });
});

test('PDF page sizes are clamped to the PDF user-space range, and unreadable ones fall back', () => {
  assert.deepEqual(pdfPageSize(10, 20000), { kind: 'pdf', widthPt: 72, heightPt: 14400 });
  assert.deepEqual(pdfPageSize(undefined, 792), LEGACY_PAGE_SIZE);
  assert.deepEqual(pdfPageSize(-1, 792), LEGACY_PAGE_SIZE);
});

test('extreme PDF shapes keep a usable layout height', () => {
  assert.equal(pageLayout({ kind: 'pdf', widthPt: 72, heightPt: 14400 }).height, 3280);
  assert.equal(pageLayout({ kind: 'pdf', widthPt: 14400, heightPt: 72 }).height, 205);
  assert.equal(pageLayout({ kind: 'pdf', widthPt: 842, heightPt: 595 }).height, 579);
});

test('export sheets use exact paper points, or the source page for PDF pages', () => {
  assert.deepEqual(exportSheet(PAPER_SIZES.a4, false), { width: 595.28, height: 841.89 });
  assert.equal(exportSheet(PAPER_SIZES.a4, true), 'source');
});

test('a PDF page matching the canvas shape prints at its own size', () => {
  assert.deepEqual(pdfSourceSheet({ width: 820, height: 1160 }, { width: 595.28, height: 841.89 }),
    { width: 595.28, height: 841.89 });
});

test('a PDF page of another shape keeps its size and the sheet grows around the canvas', () => {
  const sheet = pdfSourceSheet({ width: 820, height: 1061 }, { width: 595.28, height: 841.89 });
  assert.ok(Math.abs(sheet.height - 841.89) < 1e-9);
  assert.ok(Math.abs(sheet.width - 841.89 * 820 / 1061) < 1e-9);
});

test('print passes split on size changes and the pass limit, preserving order', () => {
  const letter = { width: 612, height: 792 };
  const a4 = { width: 595.28, height: 841.89 };
  assert.deepEqual(groupPrintPasses([letter, letter, a4, a4, a4, letter], 2), [[0, 1], [2, 3], [4], [5]]);
  assert.deepEqual(groupPrintPasses([], 8), []);
});

test('page size comparison and PDF lock', () => {
  assert.equal(samePageSize(PAPER_SIZES.a4, { ...PAPER_SIZES.a4 }), true);
  assert.equal(samePageSize(PAPER_SIZES.a4, PAPER_SIZES.letter), false);
  assert.equal(canChangePageSize('pdf'), false);
  assert.equal(canChangePageSize('lined'), true);
});

test('new notes default to US Letter only where Letter is the standard paper', () => {
  for (const region of ['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'VE', 'GT', 'PR', 'us']) {
    assert.equal(defaultPaperSizeForRegion(region), 'letter', region);
  }
  for (const region of ['DE', 'GB', 'FR', 'JP', 'CN', 'TW', 'KR', 'BR', 'ES', 'IN', 'AU', 'RU', 'NL']) {
    assert.equal(defaultPaperSizeForRegion(region), 'a4', region);
  }
});

test('an unknown region defaults new notes to A4, the international standard', () => {
  assert.equal(defaultPaperSizeForRegion(null), 'a4');
  assert.equal(defaultPaperSizeForRegion(undefined), 'a4');
  assert.equal(defaultPaperSizeForRegion(''), 'a4');
});
