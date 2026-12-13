import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCatalog } from '../src/services/catalogStore.ts';
import { parseDriveManifest } from '../src/services/iCloudNotebookFormat.ts';
import { COVER_PRESETS, coverPreset, isCoverPresetId, isStoredCoverId } from '../src/utils/coverPresets.ts';

const now = '2026-12-12T12:00:00.000Z';
const note = (extra) => ({
  id: 'note-1', title: 'Note', folderId: null, createdAt: now, updatedAt: now,
  backgroundType: 'plain', pdfUri: null, thumbnailUri: null, ...extra,
});
const catalog = (n) => parseCatalog(JSON.stringify({ notes: [n], folders: [] })).notes[0];

test('built-in covers have unique ids, valid colors and stored-id shapes', () => {
  const ids = COVER_PRESETS.map(preset => preset.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length >= 8);
  for (const preset of COVER_PRESETS) {
    assert.ok(isStoredCoverId(preset.id), preset.id);
    assert.ok(isCoverPresetId(preset.id));
    for (const color of [preset.base, preset.spine, preset.accent]) assert.match(color, /^#[0-9A-F]{6}$/);
  }
});

test('preset lookup ignores unknown and empty ids', () => {
  assert.equal(coverPreset('forest')?.id, 'forest');
  assert.equal(coverPreset('from-a-newer-version'), null);
  assert.equal(coverPreset(null), null);
  assert.equal(coverPreset(undefined), null);
  assert.equal(isCoverPresetId('from-a-newer-version'), false);
});

test('the catalog keeps well-formed cover ids, including ones this version does not know', () => {
  assert.equal(catalog(note({ coverPreset: 'ink' })).coverPreset, 'ink');
  assert.equal(catalog(note({ coverPreset: 'from-a-newer-version' })).coverPreset, 'from-a-newer-version');
  for (const bad of ['', 'Ink', '../x', 'a'.repeat(40), 7, null, { id: 'ink' }]) {
    assert.equal('coverPreset' in catalog(note({ coverPreset: bad })), false, String(bad));
  }
});

test('a built-in cover travels in an iCloud Drive notebook; a photo cover travels as a file', () => {
  const manifest = parseDriveManifest(JSON.stringify({
    version: 1, revision: 'rev-1', hasPdf: false, hasBody: true,
    note: note({ coverPreset: 'clay', customCoverUri: 'file:///local/cover.png' }),
  }));
  assert.equal(manifest.note.coverPreset, 'clay');
  assert.equal(manifest.note.customCoverUri, null);
});
