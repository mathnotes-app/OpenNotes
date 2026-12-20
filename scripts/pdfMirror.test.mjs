import assert from 'node:assert/strict';
import test from 'node:test';
import { DestinationError, syncDestination } from '../src/services/portable/mirrorEngine.ts';
import { createMirrorRunner } from '../src/services/portable/mirrorScheduler.ts';
import { contentKey, planMirror, emptyManifest } from '../src/services/portable/mirrorPlan.ts';

const T0 = '2026-12-01T10:00:00.000Z';
let clock = 1000;

function note(id, title, extra = {}) {
  return {
    id, title, folderId: null, createdAt: extra.createdAt ?? `2026-12-01T10:00:0${id.length % 10}.000Z`,
    updatedAt: T0, backgroundType: 'plain', pdfUri: null, thumbnailUri: null, ...extra,
  };
}
const folder = (id, name, parentId = null, extra = {}) => ({ id, name, parentId, createdAt: T0, updatedAt: T0, ...extra });

/** An in-memory, case-insensitive folder like APFS or a storage provider. */
function fakeDestination(key = 'folder:test') {
  const files = new Map(); // lower path -> { path, size, modified, data }
  const dirs = new Set();
  const log = [];
  let failWith = null;
  let partialWrite = null;
  const lower = path => path.normalize('NFC').toLowerCase();
  const identity = file => ({ size: file.size, modified: file.modified });
  const ensureDirs = path => {
    const created = [];
    const parts = path.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      if (!dirs.has(lower(dir))) { dirs.add(lower(dir)); created.push(dir); }
    }
    return created;
  };
  const guard = () => { if (failWith) throw new DestinationError(failWith); };
  const destination = {
    key,
    async stat(path) { guard(); const file = files.get(lower(path)); return file ? identity(file) : null; },
    async write(path, source) {
      guard();
      const createdDirectories = ensureDirs(path);
      if (partialWrite !== null) {
        // The disk filled up halfway: a truncated file is left behind.
        files.set(lower(path), { path, size: partialWrite.length, modified: ++clock, data: partialWrite });
        partialWrite = null;
        throw new DestinationError('full');
      }
      const file = { path, size: source.length, modified: ++clock, data: source };
      files.delete(lower(path));
      files.set(lower(path), file);
      log.push(['write', path]);
      return { identity: identity(file), createdDirectories };
    },
    async move(from, to, expected) {
      guard();
      const file = files.get(lower(from));
      assert.ok(file, `move source ${from} exists`);
      assert.deepEqual(identity(file), expected);
      const createdDirectories = ensureDirs(to);
      files.delete(lower(from));
      const moved = { ...file, path: to };
      files.set(lower(to), moved);
      log.push(['move', from, to]);
      return { identity: identity(moved), createdDirectories };
    },
    async remove(path, expected) {
      guard();
      const file = files.get(lower(path));
      if (!file || file.size !== expected.size || file.modified !== expected.modified) return false;
      files.delete(lower(path));
      log.push(['remove', path]);
      return true;
    },
    async removeEmptyDirectory(path) {
      guard();
      const prefix = lower(path) + '/';
      if ([...files.keys(), ...dirs].some(item => item.startsWith(prefix))) return false;
      dirs.delete(lower(path));
      log.push(['rmdir', path]);
      return true;
    },
  };
  return {
    destination, files, dirs, log,
    names: () => [...files.values()].map(file => file.path).sort(),
    userWrite(path, data) { ensureDirs(path); files.set(lower(path), { path, size: data.length, modified: ++clock, data }); },
    fail(code) { failWith = code; },
    failNextWrite(leftBehind) { partialWrite = leftBehind; },
  };
}

function fakeEnv(library) {
  const records = new Map();
  const exported = [];
  const discarded = [];
  const bodies = new Map();
  const failing = new Set();
  const env = {
    async readLibrary() { return structuredClone(library); },
    async bodyStamp(id) { return bodies.get(id) ?? 'body-1'; },
    async exportPdf(n, isCancelled) {
      if (isCancelled()) throw new Error('Export cancelled');
      if (failing.has(n.id)) throw new Error('render failed');
      exported.push(n.id);
      return `pdf:${n.id}:${n.title}:${bodies.get(n.id) ?? 'body-1'}`;
    },
    async discard(uri) { discarded.push(uri); },
    async loadRecord(key) { return records.get(key) ?? null; },
    async saveRecord(key, raw) { records.set(key, raw); },
    now: () => '2026-12-02T00:00:00.000Z',
  };
  return { env, exported, discarded, bodies, failing, records };
}

const context = () => ({ isCancelled: () => false, rendered: new Map(), failed: new Map() });
const sync = (env, dest) => syncDestination(env, dest, context());

test('mirrors folders and numbers duplicate titles in creation order', async () => {
  const library = {
    folders: [folder('f1', 'School'), folder('f2', 'Physics: 101', 'f1')],
    notes: [
      note('n1', 'Lecture', { folderId: 'f2', createdAt: '2026-01-01' }),
      note('n2', 'lecture', { folderId: 'f2', createdAt: '2026-01-02' }),
      note('n3', 'Read me?', { createdAt: '2026-01-03' }),
    ],
  };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  const status = await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Read me.pdf', 'School/Physics 101/Lecture.pdf', 'School/Physics 101/lecture (2).pdf']);
  assert.equal(status.error, null);
  assert.equal(status.remaining, 0);
  assert.equal(status.lastSyncAt, '2026-12-02T00:00:00.000Z');
});

test('an unchanged library writes nothing on the next run', async () => {
  const library = { folders: [], notes: [note('n1', 'A'), note('n2', 'B')] };
  const { env, exported } = fakeEnv(library);
  const fake = fakeDestination();
  await sync(env, fake.destination);
  fake.log.length = 0;
  exported.length = 0;
  await sync(env, fake.destination);
  assert.deepEqual(fake.log, []);
  assert.deepEqual(exported, []);
});

test('renaming the first of two duplicates does not rename the second', async () => {
  const library = { folders: [], notes: [note('n1', 'Lecture', { createdAt: '1' }), note('n2', 'Lecture', { createdAt: '2' })] };
  const { env, exported } = fakeEnv(library);
  const fake = fakeDestination();
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Lecture (2).pdf', 'Lecture.pdf']);
  library.notes[0].title = 'Lecture one';
  exported.length = 0;
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Lecture (2).pdf', 'Lecture one.pdf']);
  assert.deepEqual(exported, [], 'a rename moves the file instead of rendering again');
});

test('moving a note or renaming its folder moves the PDF and removes emptied folders it created', async () => {
  const library = { folders: [folder('f1', 'Math'), folder('f2', 'Archive')], notes: [note('n1', 'Algebra', { folderId: 'f1' })] };
  const { env, exported } = fakeEnv(library);
  const fake = fakeDestination();
  await sync(env, fake.destination);
  library.notes[0].folderId = 'f2';
  exported.length = 0;
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Archive/Algebra.pdf']);
  assert.ok(fake.log.some(entry => entry[0] === 'rmdir' && entry[1] === 'Math'));
  library.folders[1].name = 'Old: stuff';
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Old stuff/Algebra.pdf']);
  assert.deepEqual(exported, []);
});

test('a case-only rename renames the file', async () => {
  const library = { folders: [], notes: [note('n1', 'lecture')] };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  await sync(env, fake.destination);
  library.notes[0].title = 'Lecture';
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Lecture.pdf']);
});

test('swapping two titles completes without overwriting either PDF', async () => {
  const library = { folders: [], notes: [note('n1', 'A', { createdAt: '1' }), note('n2', 'B', { createdAt: '2' })] };
  const { env, bodies } = fakeEnv(library);
  bodies.set('n1', 'one'); bodies.set('n2', 'two');
  const fake = fakeDestination();
  await sync(env, fake.destination);
  library.notes[0].title = 'B';
  library.notes[1].title = 'A';
  const status = await sync(env, fake.destination);
  assert.equal(status.remaining, 0);
  assert.match(fake.files.get('b.pdf').data, /^pdf:n1:.*:one$/);
  assert.match(fake.files.get('a.pdf').data, /^pdf:n2:.*:two$/);
  assert.deepEqual(fake.names(), ['A.pdf', 'B.pdf']);
});

test('trashing removes the PDF, restoring brings it back', async () => {
  const library = { folders: [], notes: [note('n1', 'Diary')] };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  await sync(env, fake.destination);
  library.notes[0].trashedAt = '2026-12-03';
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), []);
  delete library.notes[0].trashedAt;
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Diary.pdf']);
  library.notes.length = 0;
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), [], 'permanent deletion removes it too');
});

test('never overwrites or deletes a file OpenNotes did not write', async () => {
  const library = { folders: [], notes: [note('n1', 'Taxes')] };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  fake.userWrite('Taxes.pdf', 'my own file');
  await sync(env, fake.destination);
  assert.equal(fake.files.get('taxes.pdf').data, 'my own file');
  assert.deepEqual(fake.names(), ['Taxes (2).pdf', 'Taxes.pdf']);
  library.notes.length = 0;
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Taxes.pdf']);
  assert.equal(fake.files.get('taxes.pdf').data, 'my own file');
});

test('a PDF edited in another app is kept, and the update is saved beside it', async () => {
  const library = { folders: [], notes: [note('n1', 'Plan')] };
  const { env, bodies } = fakeEnv(library);
  const fake = fakeDestination();
  await sync(env, fake.destination);
  fake.userWrite('Plan.pdf', 'annotated in a desktop PDF editor');
  bodies.set('n1', 'body-2');
  const status = await sync(env, fake.destination);
  assert.equal(fake.files.get('plan.pdf').data, 'annotated in a desktop PDF editor');
  assert.equal(fake.files.get('plan (2).pdf').data, 'pdf:n1:Plan:body-2');
  assert.deepEqual(status.keptEdited, ['Plan.pdf']);
  library.notes[0].trashedAt = 'now';
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Plan.pdf'], 'trash removes only the copy OpenNotes still owns');
});

test('an interrupted write is owned and finished on the next run', async () => {
  const library = { folders: [], notes: [note('n1', 'Notes')] };
  const { env, records } = fakeEnv(library);
  const fake = fakeDestination();
  records.set(fake.destination.key, JSON.stringify({ manifest: { ...emptyManifest(), pending: { n1: 'Notes.pdf' } } }));
  fake.userWrite('Notes.pdf', 'trunc');
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Notes.pdf']);
  assert.equal(fake.files.get('notes.pdf').data, 'pdf:n1:Notes:body-1');
});

test('a write that failed halfway is finished in place while its leftover is untouched', async () => {
  const library = { folders: [], notes: [note('n1', 'Notes')] };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  fake.failNextWrite('trunc');
  await assert.rejects(sync(env, fake.destination), error => error.code === 'full');
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Notes.pdf']);
  assert.equal(fake.files.get('notes.pdf').data, 'pdf:n1:Notes:body-1');
});

test('a file someone puts where a write failed is never overwritten or deleted', async () => {
  const library = { folders: [], notes: [note('n1', 'Notes')] };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  fake.failNextWrite('trunc');
  await assert.rejects(sync(env, fake.destination), error => error.code === 'full');
  fake.userWrite('Notes.pdf', 'a different file from a sync client');
  await sync(env, fake.destination);
  assert.equal(fake.files.get('notes.pdf').data, 'a different file from a sync client');
  assert.equal(fake.files.get('notes (2).pdf').data, 'pdf:n1:Notes:body-1');
  // Trashing the note removes only the PDF OpenNotes wrote.
  library.notes[0].trashedAt = T0;
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Notes.pdf']);
  assert.equal(fake.files.get('notes.pdf').data, 'a different file from a sync client');
});

test('a note that fails to render is reported and the others still sync', async () => {
  const library = { folders: [], notes: [note('n1', 'Broken'), note('n2', 'Fine')] };
  const { env, failing } = fakeEnv(library);
  failing.add('n1');
  const fake = fakeDestination();
  const status = await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['Fine.pdf']);
  assert.deepEqual(status.failedNotes, ['Broken']);
  assert.equal(status.remaining, 0, 'a known failure is not counted as pending work');
});

test('destination errors propagate and keep the manifest for the next attempt', async () => {
  const library = { folders: [], notes: [note('n1', 'A')] };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  fake.fail('permission');
  await assert.rejects(sync(env, fake.destination), error => error.code === 'permission');
  fake.fail(null);
  await sync(env, fake.destination);
  assert.deepEqual(fake.names(), ['A.pdf']);
});

test('content key ignores title, folder and timestamps but not paper', () => {
  const a = note('n1', 'A');
  assert.equal(contentKey(a, 's'), contentKey({ ...a, title: 'B', folderId: 'x', updatedAt: 'later', customCoverUri: 'c' }, 's'));
  assert.notEqual(contentKey(a, 's'), contentKey({ ...a, backgroundType: 'lined' }, 's'));
  assert.notEqual(contentKey(a, 's'), contentKey({ ...a, pageSize: 'a4' }, 's'), 'new metadata fields count as content');
  assert.notEqual(contentKey(a, 's'), contentKey(a, 't'));
});

test('plans are deterministic regardless of catalog order', () => {
  const notes = [note('n2', 'X', { createdAt: '2' }), note('n1', 'X', { createdAt: '1' }), note('n3', 'X', { createdAt: '2' })];
  const contents = new Map(notes.map(n => [n.id, 'c']));
  const one = planMirror({ notes, folders: [], manifest: emptyManifest(), contents, blocked: new Set() });
  const two = planMirror({ notes: [...notes].reverse(), folders: [], manifest: emptyManifest(), contents, blocked: new Set() });
  assert.deepEqual([...one.paths].sort(), [...two.paths].sort());
  assert.equal(one.paths.get('n1'), 'X.pdf');
  assert.equal(one.paths.get('n2'), 'X (2).pdf');
  assert.equal(one.paths.get('n3'), 'X (3).pdf');
});

test('runner debounces changes and cancels a stale render when its note is saved', async () => {
  const library = { folders: [], notes: [note('n1', 'Live')] };
  const { env } = fakeEnv(library);
  const fake = fakeDestination();
  const timers = [];
  const statuses = [];
  let release;
  let renders = 0;
  const slowEnv = {
    ...env,
    exportPdf: async (n, isCancelled) => {
      renders++;
      if (renders === 1) await new Promise(resolve => { release = resolve; });
      if (isCancelled()) throw new Error('Export cancelled');
      return env.exportPdf(n, isCancelled);
    },
  };
  const runner = createMirrorRunner({
    env: slowEnv,
    destinations: async () => [{ slot: 'folder', open: async () => fake.destination, errorKey: async () => fake.destination.key }],
    debounceMs: 5000,
    setTimer: (fn) => { timers.push(fn); return timers.length; },
    clearTimer: (handle) => { timers[handle - 1] = null; },
    onStatus: (slot, status) => statuses.push(status),
  });
  runner.schedule();
  runner.schedule();
  assert.equal(timers.filter(Boolean).length, 1, 'only the last change in the window runs');
  const first = runner.runNow();
  await new Promise(resolve => setImmediate(resolve));
  runner.noteSaved('n1');
  release();
  await first;
  assert.deepEqual(fake.names(), [], 'the stale render was discarded');
  await runner.runNow();
  assert.deepEqual(fake.names(), ['Live.pdf']);
  assert.equal(statuses.at(-1).error, null);
});

test('runner records a destination that cannot be opened', async () => {
  const { env, records } = fakeEnv({ folders: [], notes: [] });
  const statuses = [];
  const runner = createMirrorRunner({
    env,
    destinations: async () => [{ slot: 'folder', open: async () => { throw new DestinationError('missing'); }, errorKey: async () => 'folder:x' }],
    debounceMs: 1, setTimer: () => 1, clearTimer: () => {},
    onStatus: (slot, status) => statuses.push([slot, status]),
  });
  await runner.runNow();
  assert.equal(statuses.at(-1)[1].error, 'missing');
  assert.equal(JSON.parse(records.get('folder:x')).status.error, 'missing');
});
