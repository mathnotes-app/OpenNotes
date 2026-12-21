import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rebaseAppDocumentUri } from '../src/utils/appDocumentUri.ts';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as format from '../src/services/iCloudNotebookFormat.ts';
import * as catalogFormat from '../src/services/catalogStore.ts';
import { createPromiseQueue } from '../src/utils/promiseQueue.ts';
import * as pageTrash from '../src/utils/pageTrash.ts';

const source = ts.transpileModule(
  readFileSync(new URL('../src/services/iCloudDrive.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

const note = {
  id: 'note-original',
  title: 'Design drawings',
  updatedAt: '2026-11-21T12:00:00.000Z',
  createdAt: '2026-11-21T12:00:00.000Z',
  folderId: null,
  backgroundType: 'pdf',
  lineSpacing: 'custom-40',
  pdfUri: 'file:///local/source.pdf',
  thumbnailUri: null,
};
const editTime = '2026-11-21T12:01:00.000Z';
const laterTime = '2026-11-21T12:02:00.000Z';

function device(label, remote, notes = []) {
  const kv = new Map();
  const staged = new Map();
  const exports = {};
  let catalog = { version: 1, notes, folders: [], deletedNoteIds: {} };
  let counter = 0;
  let account = 'my-account';
  let loseAcknowledgment = false;
  const extraListing = [];
  const reads = [];
  const newId = () => label + '-' + ++counter;
  const native = {
    getAccount: async () => account,
    listNotebooks: async () => [...remote.keys(), ...extraListing],
    readNotebook: async (name, _account, revision, stageId) => {
      reads.push(name);
      const file = remote.get(name);
      if (!file || file.pending) return { state: 'pending' };
      const current = file.revision !== revision;
      if (!current && !file.conflicts?.length) return { state: 'unchanged', uploadPending: file.uploadPending };
      if (current) staged.set(stageId + '/current/', structuredClone(file));
      const conflicts = (file.conflicts ?? []).map((entry, index) => {
        const item = 'conflict-' + index;
        staged.set(stageId + '/' + item + '/', structuredClone(entry));
        return item;
      });
      return { state: 'ready', current, conflicts };
    },
    writeNotebook: async (name, expectedAccount, revision, stageId) => {
      assert.equal(expectedAccount, account);
      if ((remote.get(name)?.revision ?? null) !== revision) throw Error('changed');
      remote.set(name, structuredClone(staged.get(stageId + '/')));
      if (loseAcknowledgment) throw Error('write reached iCloud before disconnecting');
      return true;
    },
    resolveConflicts: async (name, _account, revisions) => {
      const file = remote.get(name);
      file.conflicts = file.conflicts.filter(entry => !revisions.includes(entry.revision));
      return true;
    },
  };
  const storage = {
    getItem: async key => kv.get(key) ?? null,
    setItem: async (key, value) => { kv.set(key, value); },
    removeItem: async key => { kv.delete(key); },
  };
  const files = {
    newStage: () => {
      const id = newId();
      return { id, uri: id + '/', clean: async () => {
        for (const key of staged.keys()) if (key.startsWith(id + '/')) staged.delete(key);
      } };
    },
    stageLocalNotebook: async (uri, local, id) => {
      const manifest = { version: 1, revision: newId(), note: { ...local, id }, hasBody: true, hasPdf: true };
      staged.set(uri, manifest);
      return manifest;
    },
    readDriveManifest: async uri => staged.get(uri),
    canReplaceNotebookPdf: async () => true,
    installStagedNotebook: async (_uri, manifest, id) => ({ ...manifest.note, id }),
  };
  vm.runInNewContext(source, { exports, require(name) {
    if (name === '@react-native-async-storage/async-storage') return { default: storage };
    if (name === 'expo-file-system/legacy') return { documentDirectory: 'file:///local/', readAsStringAsync: async () => JSON.stringify(catalog) };
    if (name === 'react-native') return { Platform: { OS: 'ios' }, NativeModules: { ICloudDriveNotebooks: native } };
    if (name === '../i18n') return { t: { drive: { conflictCopy: title => title + ' (Conflict copy)' } } };
    if (name === '../utils/id') return { noteId: newId };
    if (name === '../utils/promiseQueue') return { createPromiseQueue };
    if (name === './catalogEnv') return { catalogStore: { mutate: async change => { catalog = await change(catalog) ?? catalog; } } };
    if (name === './catalogStore') return catalogFormat;
    if (name === './notesRepo') return {
      getNote: async id => catalog.notes.find(item => item.id === id),
      noteIO: createPromiseQueue(),
    };
    if (name === './iCloudNotebookFiles') return files;
    if (name === './iCloudNotebookFormat') return format;
    if (name === './portable/mirrorSignals') return { signalLibraryChanged: () => {} };
    throw Error('Unexpected import: ' + name);
  } });
  return {
    ...exports,
    sync: () => exports.syncDriveLibrary(() => true),
    notes: () => catalog.notes,
    edit: (title, updatedAt) => { catalog.notes = catalog.notes.map(item => ({ ...item, title, updatedAt })); },
    deleteLocally: () => { catalog.notes = []; },
    changeAccount: next => { account = next; },
    loseAcknowledgment: next => { loseAcknowledgment = next; },
    listAlso: (...names) => extraListing.push(...names),
    reads,
  };
}

test('a notebook publishes, appears on a second device, and edits travel back', async () => {
  const cloud = new Map();
  const ipad = device('ipad', cloud, [note]);
  const iphone = device('iphone', cloud);
  await ipad.addNoteToDrive(note.id);
  assert.match([...cloud.keys()][0], /^Design drawings .*\.opennotes$/);
  assert.equal(await iphone.sync(), 'off');
  await iphone.setDriveEnabled(true);
  assert.equal(await iphone.sync(), 'complete');
  assert.equal(iphone.notes()[0].id, note.id);
  iphone.edit('Edited from iPhone', editTime);
  await iphone.sync();
  await ipad.sync();
  assert.equal(ipad.notes()[0].title, 'Edited from iPhone');
  assert.equal(ipad.notes()[0].id, note.id);
});

test('a local iCloud file stays pending until the system finishes uploading it', async () => {
  const cloud = new Map();
  const ipad = device('ipad', cloud, [note]);
  await ipad.addNoteToDrive(note.id);
  const [file] = cloud.values();
  file.uploadPending = true;
  assert.equal(await ipad.sync(), 'pending');
  assert.equal(ipad.notes()[0].id, note.id);
  file.uploadPending = false;
  assert.equal(await ipad.sync(), 'complete');
});

test('concurrent edits preserve the local version and the version from iCloud', async () => {
  const cloud = new Map();
  const ipad = device('ipad', cloud, [note]);
  const iphone = device('iphone', cloud);
  await ipad.addNoteToDrive(note.id);
  await iphone.setDriveEnabled(true);
  await iphone.sync();
  ipad.edit('iPad changes', editTime);
  iphone.edit('iPhone changes', laterTime);
  await iphone.sync();
  await ipad.sync();
  assert.deepEqual([...ipad.notes()].map(item => item.title), ['iPhone changes', 'iPad changes (Conflict copy)']);
  await ipad.sync();
  assert.equal(ipad.notes().length, 2);
});

test('a completed upload recovers after an interrupted acknowledgement, and stops on account change', async () => {
  const cloud = new Map();
  const ipad = device('ipad', cloud, [note]);
  ipad.loseAcknowledgment(true);
  await assert.rejects(ipad.addNoteToDrive(note.id), /disconnecting/);
  ipad.loseAcknowledgment(false);
  assert.equal(await ipad.sync(), 'complete');
  assert.equal(ipad.notes().length, 1);
  const published = [...cloud.values()][0].revision;
  ipad.edit('Keep this on the original account', editTime);
  ipad.changeAccount('another-account');
  assert.equal(await ipad.sync(), 'unavailable');
  assert.equal([...cloud.values()][0].revision, published);
});

test('deleting a local copy keeps its Files document and avoids importing it again', async () => {
  const cloud = new Map();
  const ipad = device('ipad', cloud, [note]);
  await ipad.addNoteToDrive(note.id);
  ipad.deleteLocally();
  await ipad.sync();
  assert.equal(cloud.size, 1);
  assert.equal(ipad.notes().length, 0);
});

test('the portable format handles legacy blank pages and rejects paths from a Files document', () => {
  const body = { version: '1.0', pages: [{ id: 'page-1', title: 'Page 1', rotation: 0, previewUri: 'file:///old.png' }] };
  assert.equal(format.mapNotebookAssets(body, () => assert.fail('no attachments')).pages[0].previewUri, undefined);
  // Empty ink as an empty string becomes the JSON form the native export codec accepts.
  const emptyInk = { version: '1.0', pages: [{ id: 'p1', data: '' }, { id: 'p2', data: '{"pages":{"0":"AAAA"}}' }, { id: 'p3' }] };
  assert.deepEqual(format.mapNotebookAssets(emptyInk, () => '').pages.map(page => page.data),
    [format.EMPTY_PAGE_INK, '{"pages":{"0":"AAAA"}}', undefined]);
  assert.equal(format.isNotebookFileUrl('file:///OpenNotes/Design%20drawings.opennotes/'), true);
  assert.equal(format.isNotebookFileUrl('https://example.invalid/a.opennotes'), false);
  assert.throws(() => format.validateAssetName('../../private.jpg'));
  assert.throws(() => format.parseDriveManifest(JSON.stringify({
    version: 1, revision: 'r1', note, hasBody: true, hasPdf: true, cover: 'file:///local.jpg',
  })));
});

test('an actual package round trip preserves PDF and image bytes and reuses unchanged attachments', async () => {
  const temp = await fs.mkdtemp(tmpdir() + '/opennotes-drive-');
  const root = pathToFileURL(temp).href + '/';
  const FS = {
    documentDirectory: root,
    cacheDirectory: root + 'cache/',
    makeDirectoryAsync: (uri, opts) => fs.mkdir(fileURLToPath(uri), { recursive: opts.intermediates }),
    copyAsync: ({ from, to }) => fs.copyFile(fileURLToPath(from), fileURLToPath(to)),
    moveAsync: ({ from, to }) => fs.rename(fileURLToPath(from), fileURLToPath(to)),
    deleteAsync: uri => fs.rm(fileURLToPath(uri), { recursive: true, force: true }),
    writeAsStringAsync: (uri, contents) => fs.writeFile(fileURLToPath(uri), contents),
    readAsStringAsync: uri => fs.readFile(fileURLToPath(uri), 'utf8'),
    readDirectoryAsync: uri => fs.readdir(fileURLToPath(uri)),
    getInfoAsync: async (uri, options) => {
      try {
        const stat = await fs.stat(fileURLToPath(uri));
        const md5 = options?.md5
          ? createHash('md5').update(await fs.readFile(fileURLToPath(uri))).digest('hex')
          : undefined;
        return { exists: true, isDirectory: stat.isDirectory(), size: stat.size, md5 };
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return { exists: false };
      }
    },
  };
  const pdfBytes = Buffer.from('%PDF-1.4\n% fake binary fixture\n');
  const imageBytes = Buffer.from([0xff, 0xd8, 0x09, 0xff, 0xd9]);
  const pdf = id => root + 'pdfs/' + id + '.pdf';
  const images = root + 'images/' + note.id + '/';
  const photo = images + 'photo.jpg';
  const ink = '{"pages":{"0":{"ink":"fixture"}}}';
  const localBody = { version: '1.0', pages: [{
    id: 'page-1', title: 'Page 1', data: ink, rotation: 0,
    insertedElements: [{ id: 'image', sourceUri: photo, renderedImageUri: photo }],
  }] };
  const exports = {};
  const bodies = new Map();
  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/services/iCloudNotebookFiles.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  vm.runInNewContext(compiled, { exports, require(name) {
    if (name === 'expo-file-system/legacy') return FS;
    if (name === '../utils/appDocumentUri') return { rebaseAppDocumentUri };
    if (name === '../utils/id') return { noteId: () => 'note-test-revision' };
    if (name === './pdfStorage') return {
      pdfUriForNote: pdf,
      ensureDirectoryForSyncedPdf: () => FS.makeDirectoryAsync(root + 'pdfs/', { intermediates: true }),
    };
    if (name === './noteBodyStorage') return {
      readBody: async () => ({ kind: 'ok', data: localBody }),
      writeBody: async (id, body) => { bodies.set(id, body); return true; },
    };
    if (name === './iCloudNotebookFormat') return format;
    if (name === './portable/mirrorSignals') return { signalLibraryChanged: () => {} };
    if (name === '../notebookTools/voiceStorage') return { voiceDirectory: scope => root + 'voice-notes/v1-' + encodeURIComponent(scope) + '/' };
    if (name === './pageTrashStore') return { listTrashedPagesForNote: async () => [], saveTrashedPage: async () => {} };
    if (name === '../utils/pageTrash') return pageTrash;
    throw Error('Unexpected import: ' + name);
  } });
  const voiceBytes = Buffer.from('fake m4a audio');
  try {
    await FS.makeDirectoryAsync(root + 'pdfs/', { intermediates: true });
    await FS.makeDirectoryAsync(images, { intermediates: true });
    await fs.writeFile(fileURLToPath(pdf(note.id)), pdfBytes);
    await fs.writeFile(fileURLToPath(photo), imageBytes);
    const stage = exports.newStage();
    await exports.stageLocalNotebook(stage.uri, { ...note, pdfUri: pdf(note.id), customCoverUri: photo });
    const portable = JSON.parse(await FS.readAsStringAsync(stage.uri + 'body.json'));
    assert.equal(portable.pages[0].insertedElements[0].sourceUri, 'asset-0.jpg');

    const manifest = await exports.readDriveManifest(stage.uri);
    const received = await exports.installStagedNotebook(stage.uri, manifest, 'remote-copy');
    const second = await exports.installStagedNotebook(stage.uri, { ...manifest, revision: 'other-revision' }, 'remote-copy');
    assert.deepEqual(await fs.readFile(fileURLToPath(received.pdfUri)), pdfBytes);
    assert.deepEqual(await fs.readFile(fileURLToPath(received.customCoverUri)), imageBytes);
    assert.equal(received.customCoverUri, second.customCoverUri);
    assert.equal(bodies.get(received.id).pages[0].data, ink);
    assert.equal(bodies.get(received.id).pages[0].insertedElements[0].sourceUri, received.customCoverUri);
    assert.equal(manifest.voice, undefined, 'iCloud Drive packages stay readable by earlier releases');

    await FS.makeDirectoryAsync(root + 'voice-notes/v1-' + note.id + '/', { intermediates: true });
    await fs.writeFile(fileURLToPath(root + 'voice-notes/v1-' + note.id + '/1734000000000.m4a'), voiceBytes);
    await fs.writeFile(fileURLToPath(root + 'voice-notes/v1-' + note.id + '/notes.txt'), 'not a clip');
    const exported = exports.newStage();
    const withVoice = await exports.stageLocalNotebook(exported.uri, { ...note, pdfUri: pdf(note.id) }, note.id, { includeVoice: true });
    assert.equal(JSON.stringify(withVoice.voice), '["voice-1734000000000.m4a"]');
    const parsed = await exports.readDriveManifest(exported.uri);
    assert.deepEqual(parsed.voice, ['voice-1734000000000.m4a']);
    await exports.installStagedNotebook(exported.uri, parsed, 'restored');
    assert.deepEqual(await fs.readFile(fileURLToPath(root + 'voice-notes/v1-restored/1734000000000.m4a')), voiceBytes);
    assert.throws(() => format.parseDriveManifest(JSON.stringify({ ...parsed, voice: ['../x.m4a'] })), /Invalid/);
    assert.throws(() => format.parseDriveManifest(JSON.stringify({ ...parsed, voice: ['voice-1.m4a', 'voice-1.m4a'] })), /Invalid/);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

test('sync ignores the PDF mirror folder and anything that is not a top-level package', async () => {
  const cloud = new Map();
  const ipad = device('ipad', cloud, [note]);
  await ipad.addNoteToDrive(note.id);
  ipad.listAlso('PDFs', 'PDFs/School/Lecture.pdf', 'PDFs/Old.opennotes', 'Design drawings.pdf', '.hidden.opennotes', '.opennotes');
  assert.equal(await ipad.sync(), 'complete');
  assert.deepEqual(ipad.reads, [...cloud.keys()]);
  assert.equal(ipad.notes().length, 1, 'no PDF became a note or a conflict copy');
  assert.equal(format.DRIVE_PDF_FOLDER, 'PDFs');
  for (const name of ['PDFs', 'PDFs/a.opennotes', 'a.pdf', '.a.opennotes', '.opennotes', 'a\\b.opennotes']) {
    assert.equal(format.isSyncedNotebookName(name), false, name);
  }
  assert.equal(format.isSyncedNotebookName('Lecture — note-1-abc.opennotes'), true);
});

test('the portable notebook format carries the note page size', () => {
  const a4 = { kind: 'a4', widthPt: 595.28, heightPt: 841.89 };
  const manifest = format.parseDriveManifest(JSON.stringify({
    version: 1, revision: 'r1', hasBody: true, hasPdf: false,
    note: { id: 'note-a4', title: 'A4', updatedAt: '2026-12-01T00:00:00.000Z', backgroundType: 'grid', pageSize: a4 },
  }));
  assert.deepEqual(manifest.note.pageSize, a4);
  const legacy = format.parseDriveManifest(JSON.stringify({
    version: 1, revision: 'r1', hasBody: true, hasPdf: false,
    note: { id: 'note-old', title: 'Old', updatedAt: '2026-12-01T00:00:00.000Z', backgroundType: 'grid' },
  }));
  assert.equal(legacy.note.pageSize, undefined);
});
