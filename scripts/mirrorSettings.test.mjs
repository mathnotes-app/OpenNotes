import assert from 'node:assert/strict';
import test from 'node:test';
import { isLegacyDriveRecord, normalizeMirrorSettings } from '../src/services/portable/mirrorSettings.ts';

test('folder settings survive, and the removed iCloud PDF copy is flagged for migration', () => {
  const stored = JSON.stringify({
    folder: { enabled: true, id: 'abc', name: 'PDFs' },
    icloud: { enabled: true, account: 'acct', folderName: 'PDFs' },
    deviceId: 'device-1',
  });
  assert.deepEqual(normalizeMirrorSettings(stored), {
    settings: { folder: { enabled: true, id: 'abc', name: 'PDFs' } }, legacyDrive: true,
  });
  // A migrated value is clean and is not rewritten again.
  const migrated = JSON.stringify(normalizeMirrorSettings(stored).settings);
  assert.deepEqual(normalizeMirrorSettings(migrated), {
    settings: { folder: { enabled: true, id: 'abc', name: 'PDFs' } }, legacyDrive: false,
  });
});

test('an iCloud-only setup keeps auto-save off instead of picking a folder for the person', () => {
  const stored = JSON.stringify({ folder: null, icloud: { enabled: true, account: 'a', folderName: 'PDFs' }, deviceId: 'd' });
  assert.deepEqual(normalizeMirrorSettings(stored), { settings: { folder: null }, legacyDrive: true });
});

test('damaged settings fall back to no folder', () => {
  for (const raw of [null, '', '{broken', '[]', '"x"', JSON.stringify({ folder: { id: 3, name: 'x' } })]) {
    assert.deepEqual(normalizeMirrorSettings(raw), { settings: { folder: null }, legacyDrive: false }, String(raw));
  }
  assert.equal(normalizeMirrorSettings(JSON.stringify({ folder: { id: 'a', name: 'b', enabled: 'yes' } })).settings.folder.enabled, false);
});

test('only status records of the old iCloud copy are cleaned up', () => {
  assert.equal(isLegacyDriveRecord('icloud-3f2a-PDFs.json'), true);
  assert.equal(isLegacyDriveRecord('icloud-3f2a-PDFs%20(iPad).json'), true);
  assert.equal(isLegacyDriveRecord('folder-abc.json'), false);
  assert.equal(isLegacyDriveRecord('icloud-.txt'), false);
});
