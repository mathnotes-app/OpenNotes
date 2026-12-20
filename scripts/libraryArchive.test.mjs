import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ArchiveError, exportLayout, folderRecords, foldersFromPaths, parseLibraryManifest, planImport,
} from '../src/services/portable/libraryArchive.ts';
import { decideNoteId, mapImportFolders } from '../src/services/portable/importMapping.ts';

const T = '2026-12-01T10:00:00.000Z';
const note = (id, title, folderId = null, extra = {}) => ({
  id, title, folderId, createdAt: extra.createdAt ?? T, updatedAt: extra.updatedAt ?? T,
  backgroundType: 'plain', pdfUri: null, thumbnailUri: null, ...extra,
});
const folder = (id, name, parentId = null, extra = {}) => ({ id, name, parentId, createdAt: T, updatedAt: T, ...extra });
const file = (name, size = 10, extra = {}) => ({ name, size, isDirectory: false, isSymlink: false, ...extra });
const catalog = (notes = [], folders = [], deletedNoteIds = {}) => ({ version: 1, notes, folders, deletedNoteIds });

function counter(prefix) {
  let n = 0;
  return () => `${prefix}-${++n}`;
}

test('export layout mirrors folders for both PDFs and packages and numbers duplicates', () => {
  const folders = [folder('f1', 'School'), folder('f2', 'Lab/Work', 'f1'), folder('t', 'Gone', null, { trashedAt: T })];
  const notes = [
    note('n1', 'Week 1', 'f2', { createdAt: '1' }),
    note('n2', 'Week 1', 'f2', { createdAt: '2' }),
    note('n3', 'Loose', 't'),
    note('n4', 'Trashed', null, { trashedAt: T }),
  ];
  const layout = exportLayout(notes, folders);
  assert.deepEqual(layout.map(item => [item.note.id, item.package, item.pdf]), [
    ['n1', 'Notebooks/School/Lab Work/Week 1.opennotes', 'PDF/School/Lab Work/Week 1.pdf'],
    ['n2', 'Notebooks/School/Lab Work/Week 1 (2).opennotes', 'PDF/School/Lab Work/Week 1 (2).pdf'],
    ['n3', 'Notebooks/Loose.opennotes', 'PDF/Loose.pdf'],
  ]);
  assert.deepEqual(folderRecords(folders).map(f => f.id), ['f1', 'f2']);
});

test('round trip: an exported layout plans back to the same packages and folders', () => {
  const folders = [folder('f1', 'School'), folder('f2', 'Physics', 'f1')];
  const notes = [note('n1', 'Forces', 'f2'), note('n2', 'Shopping')];
  const layout = exportLayout(notes, folders);
  const prefix = 'OpenNotes Library/';
  const entries = [file(prefix + 'library.json', 500), file(prefix + 'README.txt')];
  for (const item of layout) {
    for (const leaf of ['manifest.json', 'body.json', 'source.pdf', 'asset-0.png', 'voice-1734.m4a']) {
      entries.push(file(`${prefix}${item.package}/${leaf}`));
    }
    entries.push(file(prefix + item.pdf, 1000));
  }
  const plan = planImport(entries);
  assert.equal(plan.manifestEntry, prefix + 'library.json');
  assert.equal(plan.root, prefix);
  assert.deepEqual(plan.packages.map(p => p.path.slice(prefix.length)).sort(), layout.map(item => item.package).sort());
  const forces = plan.packages.find(p => p.path.endsWith('Forces.opennotes'));
  assert.deepEqual(forces.folderPath, ['School', 'Physics']);
  assert.deepEqual([...forces.files.values()].sort(), ['asset-0.png', 'body.json', 'manifest.json', 'source.pdf', 'voice-1734.m4a']);
  assert.equal(plan.totalBytes, 500 + 2 * 5 * 10, 'PDF renderings are never extracted');

  const manifest = parseLibraryManifest(JSON.stringify({
    format: 'opennotes-library', version: 1, exportedAt: T, app: 'OpenNotes',
    folders: folderRecords(folders),
    notes: layout.map(item => ({ id: item.note.id, folderId: item.note.folderId, package: item.package, pdf: item.pdf })),
  }));
  const fresh = mapImportFolders(catalog(), manifest.folders, counter('new'));
  assert.deepEqual(fresh.create.map(f => [f.id, f.name, f.parentId]), [['f1', 'School', null], ['f2', 'Physics', 'f1']]);
});

test('unsafe archives are rejected before anything is extracted', () => {
  for (const name of ['../evil.json', 'a/../../b/manifest.json', '/abs/manifest.json', 'C:/x/manifest.json', 'a\\b.opennotes\\manifest.json', 'x/\u0000/manifest.json']) {
    assert.throws(() => planImport([file('n.opennotes/manifest.json'), file(name)]),
      error => error instanceof ArchiveError && error.reason === 'unsafe', name);
  }
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('n.opennotes/body.json', 1, { isSymlink: true })]),
    error => error.reason === 'unsafe');
});

test('size bombs and absurd archives are rejected from declared sizes', () => {
  const limits = { maxEntries: 5, maxNotebooks: 1, maxFolders: 5, maxManifestBytes: 100, maxEntryBytes: 1000, maxTotalBytes: 1500 };
  assert.throws(() => planImport(Array.from({ length: 6 }, (_, i) => file(`n${i}.opennotes/manifest.json`)), limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('n.opennotes/body.json', 1001)], limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json', 101)], limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('n.opennotes/body.json', 900), file('n.opennotes/source.pdf', 900)], limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('a.opennotes/manifest.json'), file('b.opennotes/manifest.json')], limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json', -1)]), e => e.reason === 'too-large');
});

test('archives without notebooks, with duplicates or two libraries are refused', () => {
  assert.throws(() => planImport([file('photo.jpg')]), e => e.reason === 'empty');
  assert.throws(() => planImport([file('n.opennotes/body.json')]), e => e.reason === 'empty');
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('N.opennotes/MANIFEST.json')]), e => e.reason === 'malformed');
  assert.throws(() => planImport([file('library.json'), file('x/library.json'), file('n.opennotes/manifest.json')]), e => e.reason === 'malformed');
});

test('a zipped single package, macOS metadata and stray files are handled', () => {
  const plan = planImport([
    file('Lecture.opennotes/manifest.json'),
    file('Lecture.opennotes/body.json'),
    file('Lecture.opennotes/.DS_Store'),
    file('Lecture.opennotes/notes.txt'),
    file('__MACOSX/Lecture.opennotes/._manifest.json'),
    file('__MACOSX/x.opennotes/manifest.json'),
    { name: 'Lecture.opennotes/', size: 0, isDirectory: true, isSymlink: false },
  ]);
  assert.equal(plan.manifestEntry, null);
  assert.equal(plan.packages.length, 1);
  assert.deepEqual([...plan.packages[0].files.values()].sort(), ['body.json', 'manifest.json']);
  assert.deepEqual(plan.packages[0].folderPath, []);
});

test('nested packages inside a package are ignored', () => {
  const plan = planImport([file('A.opennotes/manifest.json'), file('A.opennotes/B.opennotes/manifest.json')]);
  assert.deepEqual(plan.packages.map(p => p.path), ['A.opennotes']);
});

test('library.json is validated as untrusted input', () => {
  assert.equal(parseLibraryManifest('not json'), null);
  assert.equal(parseLibraryManifest('{"format":"other","version":1,"folders":[],"notes":[]}'), null);
  assert.equal(parseLibraryManifest('{"format":"opennotes-library","version":2,"folders":[],"notes":[]}'), null);
  const parsed = parseLibraryManifest(JSON.stringify({
    format: 'opennotes-library', version: 1,
    folders: [
      { id: 'f1', name: 'A', parentId: 'missing' },
      { id: 'f1', name: 'dup' },
      { id: '../x', name: 'bad id' },
      { id: 'f2', name: '   ', parentId: 'f1', createdAt: 'yesterday' },
    ],
    notes: [
      { id: 'n1', folderId: 'f2', package: 'Notebooks/A.opennotes' },
      { id: 'n2', folderId: 'nope', package: '../escape.opennotes' },
      { id: 'n3', folderId: 'nope', package: 'Notebooks/B.opennotes', pdf: '/abs.pdf' },
    ],
  }));
  assert.deepEqual(parsed.folders.map(f => [f.id, f.name, f.parentId]), [['f1', 'A', null], ['f2', 'Folder', 'f1']]);
  assert.equal(parsed.folders[1].createdAt, new Date(0).toISOString());
  assert.deepEqual(parsed.notes, [
    { id: 'n1', folderId: 'f2', package: 'Notebooks/A.opennotes' },
    { id: 'n3', folderId: null, package: 'Notebooks/B.opennotes' },
  ]);
});

test('folders merge into live ones, keep unused ids, and never reuse trashed ids', () => {
  const existing = catalog([], [folder('f1', 'School'), folder('f9', 'Old', null, { trashedAt: T })]);
  const result = mapImportFolders(existing, [
    folder('f1', 'School renamed'),
    folder('f2', 'Physics', 'f1'),
    folder('f9', 'Recovered', 'f2'),
  ], counter('new'));
  assert.deepEqual([...result.idMap], [['f1', 'f1'], ['f2', 'f2'], ['f9', 'new-1']]);
  assert.deepEqual(result.create.map(f => [f.id, f.parentId]), [['f2', 'f1'], ['new-1', 'f2']]);
});

test('path-derived folders reuse matching live folders and survive parent cycles', () => {
  const { folders, idFor } = foldersFromPaths([['School', 'Physics'], ['School'], ['Art']], T);
  const existing = catalog([], [folder('f1', 'School')]);
  const result = mapImportFolders(existing, folders, counter('new'));
  assert.equal(result.idMap.get(idFor(['School'])), 'f1');
  assert.deepEqual(result.create.map(f => [f.name, f.parentId]), [['Physics', 'f1'], ['Art', null]]);
  assert.equal(idFor([]), null);
  const cyclic = mapImportFolders(catalog(), [folder('a', 'A', 'b'), folder('b', 'B', 'a')], counter('c'));
  assert.equal(cyclic.create.length, 2);
  assert.ok(cyclic.create.some(f => f.parentId === null), 'the cycle is cut');
});

test('identical notes are skipped, conflicting or deleted ids get new ids', () => {
  const existing = catalog([note('same', 'A'), note('edited', 'B', null, { updatedAt: 'x' }), note('trashed', 'C', null, { trashedAt: T })], [], { deleted: T });
  const reserved = new Set();
  const next = counter('new');
  assert.deepEqual(decideNoteId(existing, note('same', 'A'), reserved, next), { kind: 'skip', existingId: 'same' });
  assert.deepEqual(decideNoteId(existing, note('edited', 'B'), reserved, next), { kind: 'import', id: 'new-1' });
  assert.deepEqual(decideNoteId(existing, note('trashed', 'C'), reserved, next), { kind: 'import', id: 'new-2' });
  assert.deepEqual(decideNoteId(existing, note('deleted', 'D'), reserved, next), { kind: 'import', id: 'new-3' });
  assert.deepEqual(decideNoteId(existing, note('fresh', 'E'), reserved, next), { kind: 'import', id: 'fresh' });
  assert.deepEqual(decideNoteId(existing, note('fresh', 'E twice in one archive'), reserved, next), { kind: 'import', id: 'new-4' });
});
