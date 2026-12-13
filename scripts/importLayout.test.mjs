import assert from 'node:assert/strict';
import test from 'node:test';
import { fitImageOnPage, imagesNotebook, importKind, titleFromFilename } from '../src/utils/importLayout.ts';

test('images fit inside the page margins and keep their aspect ratio', () => {
  const wide = fitImageOnPage(4000, 1000, 820, 1061);
  assert.equal(wide.width, 740);
  assert.equal(wide.height, 185);
  assert.equal(wide.x, 40);
  assert.equal(wide.y, (1061 - 185) / 2);
  const tall = fitImageOnPage(1000, 4000, 820, 1061);
  assert.equal(tall.height, 981);
  assert.ok(Math.abs(tall.width - 981 / 4) < 1e-9);
  const unknown = fitImageOnPage(0, 0, 820, 1061);
  assert.ok(Math.abs(unknown.aspectRatio - 4 / 3) < 1e-9);
});

test('picked images become one page each, in order', () => {
  let n = 0;
  const data = imagesNotebook([{ uri: 'a.png', width: 10, height: 10 }, { uri: 'b.jpg', width: 20, height: 10 }],
    820, 1061, () => `id${n++}`, '2026-12-12T00:00:00.000Z');
  assert.equal(data.pages.length, 2);
  assert.deepEqual(data.pages.map(p => p.insertedElements[0].sourceUri), ['a.png', 'b.jpg']);
  assert.deepEqual(data.pages.map(p => p.title), ['Page 1', 'Page 2']);
  assert.equal(new Set(data.pages.map(p => p.id)).size, 2);
  assert.throws(() => imagesNotebook([], 820, 1061, () => 'x', ''));
});

test('files are classified by type or extension and titled without the extension', () => {
  assert.equal(importKind('Lecture 4.pdf', null), 'pdf');
  assert.equal(importKind('scan', 'application/pdf'), 'pdf');
  assert.equal(importKind('IMG_0001.HEIC', undefined), 'image');
  assert.equal(importKind('photo', 'image/png'), 'image');
  assert.equal(importKind('Notes.goodnotes', 'application/octet-stream'), 'unsupported');
  assert.equal(titleFromFilename('Lecture 4.pdf'), 'Lecture 4');
  assert.equal(titleFromFilename('v1.2 notes'), 'v1.2 notes');
});
