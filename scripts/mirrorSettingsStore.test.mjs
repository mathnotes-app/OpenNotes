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

const enabled = { folder: { enabled: true, id: 'f1', name: 'PDFs' } };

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

test('turning auto-save off while choosing a folder is still saving stays off', async () => {
  const storage = deferredStorage();
  const store = createSettingsStore({ write: storage.write, notify: () => {} });
  store.hydrate(enabled);
  // The user picks a new folder, and before that choice finishes saving,
  // turns auto-save off.
  const picksFolder = store.update(latest => ({ ...latest, folder: { enabled: true, id: 'f2', name: 'Class PDFs' } }));
  const turnsOff = store.update(latest => ({ ...latest, folder: { ...latest.folder, enabled: false } }));
  storage.writes[0].resolve();
  storage.writes[1].resolve();
  await Promise.all([picksFolder, turnsOff]);
  assert.deepEqual(store.get().folder, { enabled: false, id: 'f2', name: 'Class PDFs' },
    'The folder choice is kept and auto-save stays off');
  assert.deepEqual(storage.writes[1].value.folder, { enabled: false, id: 'f2', name: 'Class PDFs' },
    'The last write persists both');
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
