import assert from 'node:assert/strict';
import test from 'node:test';
import {
  firstFreePath, folderSegments, pathKey, safeRelativePath, sanitizeComponent, sanitizeFolderName,
} from '../src/services/portable/fileNames.ts';

test('sanitizeComponent removes characters other systems reject', () => {
  assert.equal(sanitizeComponent('Lecture 1: Vectors/Forces?'), 'Lecture 1 Vectors Forces');
  assert.equal(sanitizeComponent('a<b>c"d|e*f\\g'), 'a b c d e f g');
  assert.equal(sanitizeComponent('tab\there\nnewline'), 'tab here newline');
  assert.equal(sanitizeComponent('  ...hidden'), 'hidden');
  assert.equal(sanitizeComponent('trailing dots...  '), 'trailing dots');
  assert.equal(sanitizeComponent('\u202Etxt.pdf'), 'txt.pdf');
  assert.equal(sanitizeComponent('zero\u200Bwidth'), 'zerowidth');
});

test('sanitizeComponent never returns an unusable name', () => {
  for (const value of ['', '   ', '.', '..', '...', '///', '\u0000', '?*']) {
    assert.equal(sanitizeComponent(value), 'Untitled', JSON.stringify(value));
  }
  assert.equal(sanitizeComponent(undefined), 'Untitled');
  assert.equal(sanitizeComponent('CON'), '_CON');
  assert.equal(sanitizeComponent('lpt1.txt'), '_lpt1.txt');
  assert.equal(sanitizeComponent('Console'), 'Console');
});

test('sanitizeComponent normalizes and bounds UTF-8 length without splitting characters', () => {
  const decomposed = 'Cafe\u0301';
  assert.equal(sanitizeComponent(decomposed), 'Caf\u00e9');
  const long = '\u{1F600}'.repeat(100); // 4 bytes each
  const result = sanitizeComponent(long);
  assert.equal(Buffer.byteLength(result), 180);
  assert.equal([...result].every(char => char === '\u{1F600}'), true);
  const cjk = '\u6f22'.repeat(100); // 3 bytes each
  assert.equal(Buffer.byteLength(sanitizeComponent(cjk)), 180);
});

test('sanitizeComponent is idempotent', () => {
  for (const value of ['Lecture: 1', ' .x. ', 'CON', 'a'.repeat(300), 'Cafe\u0301 notes', 'nul.pdf']) {
    const once = sanitizeComponent(value);
    assert.equal(sanitizeComponent(once), once, value);
  }
});

test('folder names never look like notebook packages or PDFs', () => {
  assert.equal(sanitizeFolderName('Physics.opennotes'), 'Physics.opennotes folder');
  assert.equal(sanitizeFolderName('Scans.PDF'), 'Scans.PDF folder');
  assert.equal(sanitizeFolderName(''), 'Folder');
  assert.equal(sanitizeFolderName('Math'), 'Math');
});

test('folderSegments follows parents, roots trashed or cyclic chains', () => {
  const folder = (id, name, parentId = null, extra = {}) => ({ id, name, parentId, createdAt: '', updatedAt: '', ...extra });
  const folders = [
    folder('a', 'School'),
    folder('b', 'Physics: 101', 'a'),
    folder('c', 'Labs', 'b'),
    folder('t', 'Old', null, { trashedAt: '2026-01-01' }),
    folder('u', 'Inside old', 't'),
    folder('x', 'X', 'y'),
    folder('y', 'Y', 'x'),
    folder('d', 'Dangling', 'missing'),
  ];
  assert.deepEqual(folderSegments(folders, 'c'), ['School', 'Physics 101', 'Labs']);
  assert.deepEqual(folderSegments(folders, null), []);
  assert.deepEqual(folderSegments(folders, 'u'), []);
  assert.deepEqual(folderSegments(folders, 'x'), []);
  assert.deepEqual(folderSegments(folders, 'gone'), []);
  assert.deepEqual(folderSegments(folders, 'd'), ['Dangling']);
});

test('firstFreePath numbers duplicates case-insensitively', () => {
  const taken = new Set([pathKey('Math/Lecture.pdf'), pathKey('Math/lecture (2).pdf')]);
  assert.equal(firstFreePath(['Math'], 'LECTURE', '.pdf', taken), 'Math/LECTURE (3).pdf');
  assert.equal(firstFreePath([], 'Lecture', '.pdf', taken), 'Lecture.pdf');
});

test('safeRelativePath rejects every way out of the destination', () => {
  assert.deepEqual(safeRelativePath('Notebooks/A/b.opennotes/manifest.json'), ['Notebooks', 'A', 'b.opennotes', 'manifest.json']);
  for (const bad of ['', '/etc/passwd', '../x', 'a/../b', 'a/./b', 'a//b', 'a/', 'C:/x', 'c:x', 'a\\b', 'a\u0000b', 'a\nb', '..', '.']) {
    assert.equal(safeRelativePath(bad), null, JSON.stringify(bad));
  }
  assert.equal(safeRelativePath('x'.repeat(256)), null);
  assert.equal(safeRelativePath(42), null);
});
