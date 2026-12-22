// Page sizes and deleted pages through the portable formats: the .opennotes
// package (library export and .opennotes import), the library archive plan,
// and the PDF mirror. Packages are written and installed on a real temporary
// directory through the same code the app uses.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { rebaseAppDocumentUri } from '../src/utils/appDocumentUri.ts';
import * as format from '../src/services/iCloudNotebookFormat.ts';
import * as pageTrash from '../src/utils/pageTrash.ts';
import { DEFAULT_LIMITS, PACKAGE_FILE, planImport } from '../src/services/portable/libraryArchive.ts';
import { contentKey } from '../src/services/portable/mirrorPlan.ts';
import * as paperSpacing from '../src/utils/paperSpacing.ts';
import { PAPER_SIZES, resolvePageSize } from '../src/utils/pageSize.ts';

const A4 = PAPER_SIZES.a4;
const T = '2026-12-01T10:00:00.000Z';

function compile(path) {
  return ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}

function fileSystem(root) {
  const local = uri => fileURLToPath(uri);
  return {
    documentDirectory: root,
    cacheDirectory: root + 'cache/',
    makeDirectoryAsync: (uri, opts) => fs.mkdir(local(uri), { recursive: !!opts?.intermediates }),
    copyAsync: ({ from, to }) => fs.copyFile(local(from), local(to)),
    moveAsync: ({ from, to }) => fs.rename(local(from), local(to)),
    deleteAsync: uri => fs.rm(local(uri), { recursive: true, force: true }),
    writeAsStringAsync: (uri, contents) => fs.writeFile(local(uri), contents),
    readAsStringAsync: uri => fs.readFile(local(uri), 'utf8'),
    readDirectoryAsync: uri => fs.readdir(local(uri)),
    getInfoAsync: async (uri, options) => {
      try {
        const stat = await fs.stat(local(uri));
        const md5 = options?.md5 ? createHash('md5').update(await fs.readFile(local(uri))).digest('hex') : undefined;
        return { exists: true, isDirectory: stat.isDirectory(), size: stat.size, md5 };
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return { exists: false };
      }
    },
  };
}

/** iCloudNotebookFiles on a temporary directory, with an in-memory page Trash and note bodies. */
async function packageFiles(t) {
  const temp = await fs.mkdtemp(tmpdir() + '/opennotes-portable-');
  t.after(() => fs.rm(temp, { recursive: true, force: true }));
  const root = pathToFileURL(temp).href + '/';
  const FS = fileSystem(root);
  const bodies = new Map();
  const trash = [];
  let ids = 0;
  const exports = {};
  vm.runInNewContext(compile('../src/services/iCloudNotebookFiles.ts'), { exports, console: { warn() {} }, require(name) {
    if (name === 'expo-file-system/legacy') return FS;
    if (name === '../utils/appDocumentUri') return { rebaseAppDocumentUri };
    if (name === '../utils/id') return { noteId: () => `fresh-${++ids}` };
    if (name === './pdfStorage') return {
      pdfUriForNote: id => root + 'pdfs/' + id + '.pdf',
      ensureDirectoryForSyncedPdf: () => FS.makeDirectoryAsync(root + 'pdfs/', { intermediates: true }),
    };
    if (name === './noteBodyStorage') return {
      readBody: async id => bodies.has(id) ? { kind: 'ok', data: bodies.get(id) } : { kind: 'missing' },
      writeBody: async (id, body) => { bodies.set(id, body); return true; },
      createEmptyNotebookData: () => ({ version: '1.0', pages: [{ id: 'blank', title: 'Page 1', data: format.EMPTY_PAGE_INK }] }),
    };
    if (name === './iCloudNotebookFormat') return format;
    if (name === '../notebookTools/voiceStorage') return { voiceDirectory: scope => root + 'voice/' + scope + '/' };
    if (name === './pageTrashStore') return {
      listTrashedPagesForNote: async noteId => trash.filter(entry => entry.noteId === noteId),
      saveTrashedPage: async entry => { trash.push(structuredClone(entry)); },
    };
    if (name === '../utils/pageTrash') return pageTrash;
    throw Error('Unexpected import: ' + name);
  } });
  const images = noteId => root + 'images/' + noteId + '/';
  const writeImage = async (noteId, name, bytes) => {
    await FS.makeDirectoryAsync(images(noteId), { intermediates: true });
    await fs.writeFile(fileURLToPath(images(noteId) + name), bytes);
    return images(noteId) + name;
  };
  return { root, FS, bodies, trash, files: exports, writeImage };
}

const note = (extra = {}) => ({
  id: 'note-a4', title: 'Lab notes', folderId: 'f1', createdAt: T, updatedAt: T,
  backgroundType: 'lined', lineSpacing: 'standard', pdfUri: null, thumbnailUri: null, ...extra,
});

function deletedPage(id, extra = {}) {
  return pageTrash.createTrashedPage({
    id, noteId: 'note-a4', noteTitle: 'Lab notes', index: 1, trashedAt: T, inkPayload: '{"pages":{"0":"AAAA"}}',
    paper: { backgroundType: 'lined', lineSpacing: 'standard', pageSize: A4 },
    pages: [{ id: 'p1', title: 'Page 1', data: '' }, { id: 'p2', title: 'Page 2', data: '', ...extra }, { id: 'p3', title: 'Page 3', data: '' }],
  });
}

test('an A4 notebook and its deleted pages survive a library export package and import as a copy', async t => {
  const env = await packageFiles(t);
  const kept = await env.writeImage('note-a4', 'kept.png', Buffer.from('only on the deleted page'));
  const lost = env.root + 'images/note-a4/missing.png';
  env.bodies.set('note-a4', { version: '1.0', pages: [{ id: 'p1', title: 'Page 1', data: '' }, { id: 'p3', title: 'Page 3', data: '' }] });
  env.trash.push(
    deletedPage('kept', { insertedElements: [{ id: 'img', type: 'image', x: 1, y: 2, width: 3, height: 4, sourceUri: kept }] }),
    deletedPage('purged'),
    deletedPage('broken', { insertedElements: [{ id: 'img', type: 'image', x: 1, y: 2, width: 3, height: 4, sourceUri: lost }] }),
  );

  const stage = env.files.newStage();
  const written = await env.files.stageLocalNotebook(stage.uri, note({ pageSize: A4 }), 'note-a4',
    { includeVoice: true, trashedPages: { skip: new Set(['purged']) } });
  assert.deepEqual(written.note.pageSize, A4);
  assert.deepEqual([...written.trashedPages], ['trashed-page-0.json'], 'a purged entry and one with a missing image are left out');
  const packaged = JSON.parse(await env.FS.readAsStringAsync(stage.uri + 'trashed-page-0.json'));
  assert.equal(packaged.page.insertedElements[0].sourceUri, 'asset-0.png', 'a deleted page names package assets, never device paths');

  const manifest = await env.files.readDriveManifest(stage.uri);
  assert.deepEqual(manifest.note.pageSize, A4);
  const installed = await env.files.installStagedNotebook(stage.uri, manifest, 'imported-copy', { trashedPages: true });
  assert.deepEqual(installed.pageSize, A4);
  assert.equal(installed.id, 'imported-copy');
  assert.equal(resolvePageSize(installed.pageSize).heightPt, 841.89);

  const restored = env.trash.filter(entry => entry.noteId === 'imported-copy');
  assert.equal(restored.length, 1);
  const [entry] = restored;
  assert.notEqual(entry.id, 'kept', 'an imported deleted page gets a fresh id');
  assert.equal(entry.noteTitle, 'Lab notes');
  assert.deepEqual(entry.paper.pageSize, A4);
  assert.deepEqual(entry.remainingPageIds, ['p1', 'p3'], 'restore still finds the original position');
  assert.equal(entry.originalIndex, 1);
  const image = entry.page.insertedElements[0].sourceUri;
  assert.ok(image.startsWith(env.root + 'images/imported-copy/'));
  assert.equal(await fs.readFile(fileURLToPath(image), 'utf8'), 'only on the deleted page');
  assert.ok(pageTrash.parseTrashedPage(JSON.stringify(entry)), 'the installed entry is a valid Trash entry');
});

test('square size and per-page paper survive a package, including a deleted page', async t => {
  const env = await packageFiles(t);
  env.bodies.set('note-a4', { version: '1.0', pages: [{ id: 'p1', title: 'Page 1', data: '' }, { id: 'p3', title: 'Page 3', data: '', paperType: 'plain' }] });
  env.trash.push(deletedPage('kept', { paperType: 'dotted' }));
  const stage = env.files.newStage();
  await env.files.stageLocalNotebook(stage.uri, note({ backgroundType: 'grid', gridSpacing: '5mm', pageSize: A4 }), 'note-a4',
    { trashedPages: { skip: new Set() } });

  const manifest = await env.files.readDriveManifest(stage.uri);
  const installed = await env.files.installStagedNotebook(stage.uri, manifest, 'copy', { trashedPages: true });

  const pages = env.bodies.get('copy').pages;
  assert.deepEqual([...pages.map(page => paperSpacing.pageBackgroundType(installed, page))], ['grid-42', 'plain']);
  assert.equal(env.trash.find(entry => entry.noteId === 'copy').page.paperType, 'dotted');
});

test('a grid notebook packaged by an older version keeps its original squares', async t => {
  const env = await packageFiles(t);
  env.bodies.set('note-a4', { version: '1.0', pages: [{ id: 'p1', title: 'Page 1', data: '' }] });
  const stage = env.files.newStage();
  await env.files.stageLocalNotebook(stage.uri, note({ backgroundType: 'grid' }));

  const installed = await env.files.installStagedNotebook(stage.uri, await env.files.readDriveManifest(stage.uri), 'copy');

  assert.equal('gridSpacing' in installed, false);
  assert.equal(paperSpacing.paperBackgroundType(installed), 'grid');
});

test('a notebook without a page size stays Letter, and iCloud Drive packages carry no deleted pages', async t => {
  const env = await packageFiles(t);
  env.bodies.set('note-a4', { version: '1.0', pages: [{ id: 'p1', title: 'Page 1', data: '' }] });
  env.trash.push(deletedPage('kept'));
  const stage = env.files.newStage();
  const written = await env.files.stageLocalNotebook(stage.uri, note());
  assert.equal(written.trashedPages, undefined);
  assert.deepEqual((await fs.readdir(fileURLToPath(stage.uri))).sort(), ['body.json', 'manifest.json']);
  const manifest = await env.files.readDriveManifest(stage.uri);
  assert.equal(manifest.note.pageSize, undefined);
  const installed = await env.files.installStagedNotebook(stage.uri, manifest, 'synced');
  assert.deepEqual(resolvePageSize(installed.pageSize), PAPER_SIZES.letter);
});

test('iCloud Drive sync ignores deleted pages in a library export package, so repeated syncs add nothing', async t => {
  const env = await packageFiles(t);
  env.bodies.set('note-a4', { version: '1.0', pages: [{ id: 'p1', title: 'Page 1', data: '' }] });
  env.trash.push(deletedPage('kept'));
  const stage = env.files.newStage();
  await env.files.stageLocalNotebook(stage.uri, note({ pageSize: A4 }), 'note-a4', { trashedPages: { skip: new Set() } });
  const manifest = await env.files.readDriveManifest(stage.uri);
  assert.equal(manifest.trashedPages.length, 1);

  await env.files.installStagedNotebook(stage.uri, manifest, 'synced');
  const again = await env.files.installStagedNotebook(stage.uri, manifest, 'synced');

  assert.deepEqual(again.pageSize, A4);
  assert.equal(env.trash.some(entry => entry.noteId === 'synced'), false);
});

test('a damaged deleted page fails the install before anything is written', async t => {
  const env = await packageFiles(t);
  env.bodies.set('note-a4', { version: '1.0', pages: [{ id: 'p1', title: 'Page 1', data: '' }] });
  env.trash.push(deletedPage('kept'));
  const stage = env.files.newStage();
  await env.files.stageLocalNotebook(stage.uri, note({ pageSize: A4 }), 'note-a4', { trashedPages: { skip: new Set() } });
  await env.FS.writeAsStringAsync(stage.uri + 'trashed-page-0.json', '{"version":1,"id":"x"}');
  const manifest = await env.files.readDriveManifest(stage.uri);
  await assert.rejects(env.files.installStagedNotebook(stage.uri, manifest, 'imported', { trashedPages: true }), /damaged/);
  assert.equal(env.bodies.has('imported'), false);
  assert.equal(env.trash.some(entry => entry.noteId === 'imported'), false);
  await fs.rm(fileURLToPath(stage.uri + 'trashed-page-0.json'));
  await assert.rejects(env.files.installStagedNotebook(stage.uri, manifest, 'imported', { trashedPages: true }), /missing/);
});

test('manifests accept only well-formed, unique deleted-page lists and keep valid page sizes', () => {
  const base = { version: 1, revision: 'r1', hasBody: true, hasPdf: false, note: note({ pageSize: A4 }) };
  const parse = extra => format.parseDriveManifest(JSON.stringify({ ...base, ...extra }));
  assert.deepEqual(parse({ trashedPages: ['trashed-page-0.json', 'trashed-page-12.json'] }).trashedPages,
    ['trashed-page-0.json', 'trashed-page-12.json']);
  assert.equal(parse({ trashedPages: [] }).trashedPages, undefined);
  for (const bad of [['../trashed-page-0.json'], ['trashed-page-0.json', 'trashed-page-0.json'], ['trashed-page-1234567.json'], [7], 'trashed-page-0.json']) {
    assert.throws(() => parse({ trashedPages: bad }), /Invalid/, JSON.stringify(bad));
  }
  assert.deepEqual(parse({}).note.pageSize, A4);
  assert.deepEqual(parse({ note: note({ pageSize: { kind: 'a4', widthPt: 1, heightPt: 1 } }) }).note.pageSize, A4,
    'a known paper always uses its exact size');
  assert.equal(parse({ note: note({ pageSize: { kind: 'tabloid' } }) }).note.pageSize, undefined, 'an unknown size reads as Letter');
  assert.equal(format.trashedPagePackageName(3), 'trashed-page-3.json');
  assert.throws(() => format.trashedPagePackageName(1_000_000), /Too many/);
});

test('the archive planner extracts deleted pages and caps them like body.json', () => {
  const file = (name, size = 10) => ({ name, size, isDirectory: false, isSymlink: false });
  assert.ok(PACKAGE_FILE.test('trashed-page-0.json'));
  assert.ok(!PACKAGE_FILE.test('trashed-page-x.json'));
  const plan = planImport([file('Notebooks/A.opennotes/manifest.json'), file('Notebooks/A.opennotes/trashed-page-0.json')], 2 ** 40);
  assert.deepEqual([...plan.packages[0].files.values()].sort(), ['manifest.json', 'trashed-page-0.json']);
  const limits = { ...DEFAULT_LIMITS, maxBodyBytes: 100 };
  assert.throws(() => planImport([file('A.opennotes/manifest.json'), file('A.opennotes/trashed-page-0.json', 101)], 2 ** 40, limits),
    error => error.reason === 'too-large');
});

test('the PDF mirror re-renders when the paper changes and renders on the note paper', async () => {
  const letter = note();
  assert.notEqual(contentKey(letter, 's'), contentKey({ ...letter, pageSize: A4 }, 's'));
  assert.equal(contentKey({ ...letter, pageSize: A4 }, 's'), contentKey({ ...letter, pageSize: { ...A4 } }, 's'));

  const renders = [];
  const exports = {};
  vm.runInNewContext(compile('../src/services/portable/mirrorEnv.ts'), { exports, require(name) {
    if (name === 'expo-file-system/legacy') return { documentDirectory: 'file:///docs/' };
    if (name === '../exportProgress') return { ExportProgress: class { constructor(pages) { this.pages = pages; } update() {} } };
    if (name === '../exportService') return {
      isForegroundExportActive: () => false,
      renderNotebookPdf: async options => { renders.push(options); return 'file:///tmp/out.pdf'; },
    };
    if (name === '../notesRepo') return { readSavedNote: async () => [null, { kind: 'ok', data: { version: '1.0', pages: [{ id: 'p', data: '' }] } }] };
    if (name === '../../utils/paperSpacing') return paperSpacing;
    if (name === './mirrorEngine') return { DestinationError: class extends Error {} };
    if (['../catalogEnv', '../atomicFile', '../noteBodyStorage', '../pdfStorage', '../pdfUtilsModule', './portableFilesModule', './mirrorSettings'].includes(name)) return {};
    throw Error('Unexpected import: ' + name);
  } });
  await exports.renderSavedNotePdf({ ...letter, pageSize: A4 }, () => false);
  await exports.renderSavedNotePdf(letter, () => false);
  await exports.renderSavedNotePdf(note({ backgroundType: 'grid', gridSpacing: '10mm' }), () => false);
  assert.deepEqual(renders.map(options => options.pageSize), [A4, undefined, undefined]);
  assert.equal(renders[2].gridSpacing, '10mm', 'the mirror draws the note squares');
  assert.notEqual(contentKey(note({ gridSpacing: '5mm' }), 's'), contentKey(note({ gridSpacing: '10mm' }), 's'));
});
