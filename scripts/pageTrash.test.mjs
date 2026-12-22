import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTrashedPage, parseTrashedPage, restoreIndex, sortTrashedPages, standaloneRestore, trashablePage, withPageRestored,
} from '../src/utils/pageTrash.ts';
import { pageBackgroundType } from '../src/utils/paperSpacing.ts';

const page = (id, extra = {}) => ({ id, title: id, rotation: 0, data: '{"pages":{}}', ...extra });
const paper = { backgroundType: 'lined', lineSpacing: 'narrow', pageSize: { kind: 'a4', widthPt: 595.28, heightPt: 841.89 } };

function entry(overrides = {}) {
  return createTrashedPage({
    id: 'trashed-1', noteId: 'note-1', noteTitle: 'Physics', index: 1, inkPayload: '{"pages":{"0":"AAAA"}}',
    trashedAt: '2026-12-20T10:00:00.000Z', paper,
    pages: [page('a'), page('b', {
      textBoxes: [{ id: 't', x: 1, y: 2, width: 3, content: 'hi', color: '#000' }],
      insertedElements: [{ id: 'i', type: 'image', x: 0, y: 0, sourceUri: 'file:///Documents/images/x.jpg' }],
      previewUri: 'file:///preview.png', pdfPageNumber: 4, pageType: 'pdf',
    }), page('c')],
    ...overrides,
  });
}

test('a deleted page keeps its ink, text boxes, images and PDF page, but not its preview', () => {
  const trashed = entry();
  assert.equal(trashed.pageNumber, 2);
  assert.equal(trashed.originalIndex, 1);
  assert.deepEqual(trashed.remainingPageIds, ['a', 'c']);
  assert.equal(trashed.page.data, '{"pages":{"0":"AAAA"}}');
  assert.equal(trashed.page.textBoxes[0].content, 'hi');
  assert.equal(trashed.page.insertedElements[0].id, 'i');
  assert.equal(trashed.page.pdfPageNumber, 4);
  assert.equal(trashed.page.pageType, 'pdf');
  assert.equal('previewUri' in trashed.page, false);
  assert.throws(() => entry({ index: 7 }), /does not exist/);
});

test('stored entries round trip and damaged ones are rejected', () => {
  const trashed = entry();
  assert.deepEqual(parseTrashedPage(JSON.stringify(trashed)), trashed);
  for (const bad of ['not json', '{}', JSON.stringify({ ...trashed, version: 2 }), JSON.stringify({ ...trashed, page: { id: 'x' } }),
    JSON.stringify({ ...trashed, remainingPageIds: [1] }), JSON.stringify({ ...trashed, trashedAt: 'yesterday' })]) {
    assert.equal(parseTrashedPage(bad), null, bad);
  }
  const unknownPaper = parseTrashedPage(JSON.stringify({ ...trashed, paper: { backgroundType: 'rainbow' } }));
  assert.deepEqual(unknownPaper.paper, { backgroundType: 'plain' });
});

test('restore returns the page to its index only while the note is unchanged', () => {
  const trashed = entry();
  assert.equal(restoreIndex(trashed, ['a', 'c']), 1);
  assert.equal(restoreIndex(trashed, ['a', 'c', 'd']), 3);
  assert.equal(restoreIndex(trashed, ['c', 'a']), 2);
  assert.equal(restoreIndex(trashed, []), 0);
});

test('restoring inserts the page and renames it only when its id is taken', () => {
  const trashed = entry();
  const back = withPageRestored({ version: '1.0', pages: [page('a'), page('c')] }, trashed, () => 'fresh');
  assert.deepEqual(back.data.pages.map(p => p.id), ['a', 'b', 'c']);
  assert.equal(back.index, 1);
  const taken = withPageRestored({ version: '1.0', pages: [page('b'), page('x')] }, trashed, () => 'fresh');
  assert.deepEqual(taken.data.pages.map(p => p.id), ['b', 'x', 'fresh']);
});

test('a page whose note is gone becomes its own note; a PDF page keeps its content on blank paper', () => {
  const fromPdf = standaloneRestore({ ...entry(), paper: { backgroundType: 'pdf', pageSize: { kind: 'pdf', widthPt: 500, heightPt: 700 } } });
  assert.deepEqual(fromPdf.paper, { backgroundType: 'plain', pageSize: { kind: 'pdf', widthPt: 500, heightPt: 700 } });
  assert.equal(fromPdf.data.pages[0].pdfPageNumber, undefined);
  assert.equal(fromPdf.data.pages[0].pageType, undefined);
  assert.equal(fromPdf.data.pages[0].textBoxes.length, 1);
  const lined = { ...entry(), page: trashablePage(page('b'), 'ink') };
  assert.deepEqual(standaloneRestore(lined).paper, paper);
});

test('Trash lists the newest deletion first', () => {
  const older = { ...entry(), id: 'old', trashedAt: '2026-12-01T00:00:00.000Z' };
  const newer = { ...entry(), id: 'new', trashedAt: '2026-12-19T00:00:00.000Z' };
  assert.deepEqual(sortTrashedPages([older, newer]).map(e => e.id), ['new', 'old']);
});

test('a deleted page keeps its own paper and the note square size through Trash and into a note of its own', () => {
  const trashed = entry({
    paper: { ...paper, gridSpacing: '5mm' },
    pages: [page('a'), page('b', { paperType: 'grid' }), page('c')],
  });

  const parsed = parseTrashedPage(JSON.stringify(trashed));
  const back = withPageRestored({ version: '1.0', pages: [page('a'), page('c')] }, parsed, () => 'fresh');
  const alone = standaloneRestore(parsed);

  assert.equal(back.data.pages[1].paperType, 'grid');
  assert.equal(alone.data.pages[0].paperType, 'grid');
  assert.equal(pageBackgroundType(alone.paper, alone.data.pages[0]), 'grid-42');
});

test('a grid page added to a PDF note keeps its paper when the note is gone', () => {
  const trashed = entry({
    paper: { backgroundType: 'pdf', gridSpacing: '5mm', pageSize: paper.pageSize },
    pages: [page('a'), page('b', { paperType: 'grid' })],
  });

  const alone = standaloneRestore(trashed);

  assert.equal(alone.paper.backgroundType, 'plain');
  assert.equal(pageBackgroundType(alone.paper, alone.data.pages[0]), 'grid-42');
});

test('an old grid page restores as its own note with the original squares', () => {
  const trashed = entry({ paper: { backgroundType: 'grid' }, pages: [page('a'), page('b')] });

  const alone = standaloneRestore(parseTrashedPage(JSON.stringify(trashed)));

  assert.equal(pageBackgroundType(alone.paper, alone.data.pages[0]), 'grid');
});

test('an unknown paper on a stored page is not carried into Trash', () => {
  assert.equal('paperType' in trashablePage(page('x', { paperType: 'music' }), ''), false);
});
