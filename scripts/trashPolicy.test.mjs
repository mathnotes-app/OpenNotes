import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCatalog } from '../src/services/catalogStore.ts';
import {
  TRASH_RETENTION_MS, expiredTrashIds, isTrashed, sortTrash, trashDaysLeft,
} from '../src/utils/trashPolicy.ts';

const DAY = 86_400_000;
const now = '2026-12-12T12:00:00.000Z';
const ago = (ms) => new Date(Date.parse(now) - ms).toISOString();
const note = (id, trashedAt) => ({
  id, title: id, folderId: null, createdAt: now, updatedAt: now, backgroundType: 'plain',
  pdfUri: null, thumbnailUri: null, ...(trashedAt === undefined ? {} : { trashedAt }),
});

test('only trashed notes past the retention window expire', () => {
  const notes = [
    note('live'),
    note('fresh', ago(DAY)),
    note('edge', ago(TRASH_RETENTION_MS)),
    note('old', ago(TRASH_RETENTION_MS + DAY)),
    note('garbled', 'not a date'),
  ];
  assert.deepEqual(expiredTrashIds(notes, now), ['edge', 'old']);
  assert.deepEqual(expiredTrashIds(notes, 'not a date'), []);
});

test('days left counts down and never goes negative', () => {
  assert.equal(trashDaysLeft(note('a', now), now), 30);
  assert.equal(trashDaysLeft(note('b', ago(29.5 * DAY)), now), 1);
  assert.equal(trashDaysLeft(note('c', ago(45 * DAY)), now), 0);
});

test('trash lists the most recently deleted first and ignores live notes', () => {
  assert.equal(isTrashed(note('live')), false);
  assert.equal(isTrashed(note('gone', now)), true);
  const sorted = sortTrash([note('older', ago(3 * DAY)), note('newest', now), note('middle', ago(DAY))]);
  assert.deepEqual(sorted.map(n => n.id), ['newest', 'middle', 'older']);
});

test('trash state survives the catalog round trip and invalid dates are dropped', () => {
  const catalog = parseCatalog(JSON.stringify({ version: 1, folders: [], notes: [
    note('trashed', now), note('invalid', 'yesterday'), note('live'),
  ] }));
  const restored = parseCatalog(JSON.stringify(catalog));
  assert.equal(restored.notes[0].trashedAt, now);
  assert.equal(restored.notes[1].trashedAt, undefined);
  assert.equal(restored.notes[2].trashedAt, undefined);
});
