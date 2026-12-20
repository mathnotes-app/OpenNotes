import assert from 'node:assert/strict';
import test from 'node:test';
import { claimDriveFolder, DRIVE_MARKER, driveFolderCandidates } from '../src/services/portable/driveFolder.ts';

function drive(initial = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    async readText(folder, path) { return files.get(`${folder}/${path}`) ?? null; },
    async writeText(folder, path, text) { files.set(`${folder}/${path}`, text); },
  };
}
const marker = device => JSON.stringify({ device });

test('the first device claims "PDFs" and keeps it on later runs', async () => {
  const fs = drive();
  assert.equal(await claimDriveFolder(fs, 'PDFs', null, 'dev-a', 'iPad'), 'PDFs');
  assert.equal(JSON.parse(fs.files.get(`PDFs/${DRIVE_MARKER}`)).device, 'dev-a');
  assert.equal(await claimDriveFolder(fs, 'PDFs', 'PDFs', 'dev-a', 'iPad'), 'PDFs');
  assert.equal(fs.files.size, 1);
});

test('a second device never writes into another device\'s folder', async () => {
  const fs = drive({ [`PDFs/${DRIVE_MARKER}`]: marker('dev-a') });
  assert.equal(await claimDriveFolder(fs, 'PDFs', null, 'dev-b', 'iPhone'), 'PDFs (iPhone)');
  assert.equal(JSON.parse(fs.files.get(`PDFs/${DRIVE_MARKER}`)).device, 'dev-a');
  // Same device name on a third device gets a numbered folder.
  assert.equal(await claimDriveFolder(fs, 'PDFs', null, 'dev-c', 'iPhone'), 'PDFs (iPhone 2)');
});

test('a damaged marker is treated as someone else\'s folder', async () => {
  const fs = drive({ [`PDFs/${DRIVE_MARKER}`]: '{not json' });
  assert.equal(await claimDriveFolder(fs, 'PDFs', null, 'dev-a', 'iPad'), 'PDFs (iPad)');
});

test('a removed marker in the folder used before is claimed again', async () => {
  const fs = drive({ [`PDFs (iPad)/${DRIVE_MARKER}`]: marker('dev-x'), [`PDFs/${DRIVE_MARKER}`]: marker('dev-y') });
  assert.equal(await claimDriveFolder(fs, 'PDFs', 'PDFs (iPad 2)', 'dev-a', 'iPad'), 'PDFs (iPad 2)');
});

test('device names are made safe for folder names and every folder is taken at most once', async () => {
  const device = 'Mark\'s iPad (2)/:\u0000';
  const names = driveFolderCandidates('PDFs', 'PDFs', device);
  assert.equal(names[0], 'PDFs');
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.match(name, /^PDFs( \([^/\\:\x00-\x1f()]{1,80}\))?$/);
  const fs = drive();
  for (const name of names) fs.files.set(`${name}/${DRIVE_MARKER}`, marker('other'));
  assert.equal(await claimDriveFolder(fs, 'PDFs', null, 'dev-a', device), null);
});
