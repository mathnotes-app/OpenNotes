import assert from 'node:assert/strict';
import test from 'node:test';
import { removeNotebookPage } from '../src/utils/pageRemoval.ts';
import { pageBackgroundType } from '../src/utils/paperSpacing.ts';

const page = (id, extra = {}) => ({ id, title: `Page ${id}`, data: `{"pages":{"${id}":1}}`, rotation: 0, ...extra });
const notebook = (pages) => ({ version: '1.0', pages, originalCanvasWidth: 820 });

test('removes the chosen page and renumbers default titles only', () => {
  const data = notebook([page('1'), { ...page('2'), title: 'Proofs' }, page('3'), page('4')]);
  const next = removeNotebookPage(data, 0, false);
  assert.deepEqual(next.pages.map(p => p.title), ['Proofs', 'Page 2', 'Page 3']);
  assert.deepEqual(next.pages.map(p => p.data), [data.pages[1].data, data.pages[2].data, data.pages[3].data]);
  assert.equal(next.originalCanvasWidth, 820);
  assert.equal(data.pages.length, 4, 'input is not mutated');
});

test('PDF pages keep their own PDF page after an earlier page is removed', () => {
  const data = notebook([
    page('1', { pageType: 'pdf', pdfPageNumber: 1 }),
    page('2', { pageType: 'pdf' }), // legacy: position fallback
    page('3', { pageType: 'pdf', pdfPageNumber: 3 }),
    page('4'), // written after import: no PDF page behind it
  ]);
  const next = removeNotebookPage(data, 0, true);
  assert.deepEqual(next.pages.map(p => p.pdfPageNumber), [2, 3, undefined]);
  assert.equal(next.pages[2].pageType, 'plain');
  assert.deepEqual(next.pages.map(p => pageBackgroundType('pdf', p.pageType, p.pdfPageNumber)), ['pdf', 'pdf', 'plain']);
});

test('removing the only page leaves a single blank page', () => {
  const next = removeNotebookPage(notebook([page('1')]), 0, false);
  assert.equal(next.pages.length, 1);
  assert.equal(next.pages[0].data, '{"pages":{}}');
  assert.notEqual(next.pages[0].id, '1');
});

test('rejects an index outside the notebook', () => {
  assert.throws(() => removeNotebookPage(notebook([page('1')]), 1, false), RangeError);
  assert.throws(() => removeNotebookPage(notebook([page('1')]), -1, false), RangeError);
});
