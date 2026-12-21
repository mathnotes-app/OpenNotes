import assert from 'node:assert/strict';
import test from 'node:test';
import { createSettingsStore } from '../src/services/portable/mirrorSettingsStore.ts';

function deferredStorage() {
  const writes = [];
  return {
    writes,
    write: value => new Promise((resolve, reject) => writes.push({ value, resolve, reject })),
  };
}

const enabled = { folder: { enabled: true, id: 'f1', name: 'PDFs' }, icloud: { account: null, folderName: null } };

test('a change shows at once, before storage finishes writing', async () => {
  const storage = deferredStorage();
  let notified = 0;
  const store = createSettingsStore({ write: storage.write, notify: () => { notified += 1; } });
  store.hydrate(enabled);
  const pending = store.update(latest => ({ ...latest, folder: { ...latest.folder, enabled: false } }));
  assert.equal(store.get().folder.enabled, false, 'The switch reads off immediately');
  assert.equal(notified, 1);
  storage.writes[0].resolve();
  await pending;
  assert.equal(store.get().folder.enabled, false);
});

test('turning auto-save off while a run is in progress stays off', async () => {
  const storage = deferredStorage();
  const store = createSettingsStore({ write: storage.write, notify: () => {} });
  store.hydrate(enabled);
  // A mirror run read the settings when it started, then records the iCloud
  // folder it claimed. Meanwhile the user turns auto-save off.
  const runStarted = store.get();
  assert.equal(runStarted.folder.enabled, true);
  const userTurnsOff = store.update(latest => ({ ...latest, folder: { ...latest.folder, enabled: false } }));
  const runRecordsFolder = store.update(latest => ({ ...latest, icloud: { account: 'acct', folderName: 'OpenNotes PDFs' } }));
  storage.writes[0].resolve();
  storage.writes[1].resolve();
  await Promise.all([userTurnsOff, runRecordsFolder]);
  assert.equal(store.get().folder.enabled, false, 'The run must not turn auto-save back on');
  assert.equal(store.get().icloud.folderName, 'OpenNotes PDFs', 'The run keeps what it recorded');
  assert.equal(storage.writes[1].value.folder.enabled, false, 'The last write persists the off state');
});

test('a failed write restores the previous settings and reports the error', async () => {
  const storage = deferredStorage();
  const store = createSettingsStore({ write: storage.write, notify: () => {} });
  store.hydrate(enabled);
  const pending = store.update(latest => ({ ...latest, folder: { ...latest.folder, enabled: false } }));
  storage.writes[0].reject(new Error('disk full'));
  await assert.rejects(pending, /disk full/);
  assert.equal(store.get().folder.enabled, true);
});

test('a failed write does not undo a newer change', async () => {
  const storage = deferredStorage();
  const store = createSettingsStore({ write: storage.write, notify: () => {} });
  store.hydrate(enabled);
  const first = store.update(latest => ({ ...latest, folder: { ...latest.folder, enabled: false } }));
  const second = store.update(latest => ({ ...latest, folder: { ...latest.folder, name: 'Renamed' } }));
  storage.writes[0].reject(new Error('disk full'));
  storage.writes[1].resolve();
  await assert.rejects(first, /disk full/);
  await second;
  assert.equal(store.get().folder.name, 'Renamed');
  assert.equal(store.get().folder.enabled, false);
});

test('updating before settings are loaded is an error', async () => {
  const store = createSettingsStore({ write: async () => {}, notify: () => {} });
  await assert.rejects(store.update(latest => latest), /not loaded/);
});
