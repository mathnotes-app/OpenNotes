import assert from 'node:assert/strict';
import test from 'node:test';
import { PAPER_SIZES } from '../src/utils/pageSize.ts';
import {
  defaultGridSpacing, pageBackgroundType, pagePaper, paperBackgroundType, paperTypeForNewPage, resolveGridSpacing,
} from '../src/utils/paperSpacing.ts';

const { a4, letter } = PAPER_SIZES;
const across = background => Number(background.split('-')[1]);

test('new notes use the usual squares of their paper: 5 mm on A4, 1/4 inch on US Letter', () => {
  assert.equal(defaultGridSpacing(a4), '5mm');
  assert.equal(defaultGridSpacing(letter), 'quarter-inch');
  assert.equal(defaultGridSpacing(undefined), 'quarter-inch', 'a note without a size is US Letter');
  assert.equal(paperBackgroundType({ backgroundType: 'grid', gridSpacing: '5mm', pageSize: a4 }), 'grid-42');
  assert.equal(paperBackgroundType({ backgroundType: 'grid', gridSpacing: 'quarter-inch', pageSize: letter }), 'grid-34');
});

test('a square keeps its physical size on every paper size', () => {
  for (const [spacing, points] of [['5mm', 14.1732], ['quarter-inch', 18], ['10mm', 28.3465]]) {
    for (const pageSize of [a4, letter, { kind: 'pdf', widthPt: 960, heightPt: 540 }]) {
      const squares = across(paperBackgroundType({ backgroundType: 'dotted', gridSpacing: spacing, pageSize }));
      assert.ok(Math.abs(pageSize.widthPt / squares - points) < 0.01, `${spacing} on ${pageSize.widthPt} pt`);
    }
  }
});

test('square counts stay within what the engine draws for extreme PDF page sizes', () => {
  assert.equal(across(paperBackgroundType({ backgroundType: 'grid', gridSpacing: '5mm', pageSize: { kind: 'pdf', widthPt: 14400, heightPt: 14400 } })), 200);
  assert.equal(across(paperBackgroundType({ backgroundType: 'grid', gridSpacing: '10mm', pageSize: { kind: 'pdf', widthPt: 72, heightPt: 72 } })), 8);
});

test('grid, dotted and graph notes made before square sizes keep their exact background', () => {
  for (const backgroundType of ['grid', 'dotted', 'graph']) {
    for (const pageSize of [undefined, letter, a4]) {
      assert.equal(paperBackgroundType({ backgroundType, pageSize }), backgroundType);
      assert.equal(pageBackgroundType({ backgroundType, pageSize }, {}), backgroundType);
    }
    assert.equal(paperBackgroundType({ backgroundType, gridSpacing: 'large', pageSize: a4 }), backgroundType);
  }
});

test('a square size never changes plain, lined or PDF paper', () => {
  assert.equal(paperBackgroundType({ backgroundType: 'plain', gridSpacing: '5mm' }), 'plain');
  assert.equal(paperBackgroundType({ backgroundType: 'lined', gridSpacing: '5mm', lineSpacing: 'narrow' }), 'lined-narrow');
  assert.equal(paperBackgroundType({ backgroundType: 'pdf', gridSpacing: '5mm' }), 'pdf');
});

test('a page without its own paper follows the note, and one with it does not', () => {
  const paper = { backgroundType: 'grid', gridSpacing: '5mm', lineSpacing: 'compact', pageSize: a4 };

  assert.equal(pageBackgroundType(paper, {}), 'grid-42');
  assert.equal(pageBackgroundType(paper, { paperType: 'plain' }), 'plain');
  assert.equal(pageBackgroundType(paper, { paperType: 'lined' }), 'lined-compact');
  assert.equal(pageBackgroundType(paper, { paperType: 'graph' }), 'graph-42');
  assert.equal(pageBackgroundType(paper, { paperType: 'music' }), 'grid-42', 'an unknown paper from a newer version reads as the note paper');
});

test('PDF pages stay PDF pages, and pages added to a PDF note are blank unless they have a paper', () => {
  const paper = { backgroundType: 'pdf', pageSize: a4 };

  assert.equal(pagePaper(paper, { pageType: 'pdf', pdfPageNumber: 2, paperType: 'grid' }), 'pdf');
  assert.equal(pagePaper(paper, { pdfPageNumber: 2 }), 'pdf', 'pages saved before page types');
  assert.equal(pageBackgroundType(paper, {}), 'plain');
  assert.equal(pageBackgroundType(paper, { paperType: 'grid' }), 'grid-42');
});

test('the first grid page of an older lined note gets real squares, without touching its lines', () => {
  const paper = { backgroundType: 'lined', pageSize: letter };

  assert.equal(resolveGridSpacing(paper), 'quarter-inch');
  assert.equal(pageBackgroundType(paper, { paperType: 'grid' }), 'grid-34');
  assert.equal(pageBackgroundType(paper, {}), 'lined');
});

test('picking the note paper stores nothing on the page; any other paper is stored', () => {
  assert.equal(paperTypeForNewPage({ backgroundType: 'grid' }, 'grid'), null);
  assert.equal(paperTypeForNewPage({ backgroundType: 'grid' }, 'plain'), 'plain');
  assert.equal(paperTypeForNewPage({ backgroundType: 'pdf' }, 'plain'), null);
  assert.equal(paperTypeForNewPage({ backgroundType: 'pdf' }, 'lined'), 'lined');
});
