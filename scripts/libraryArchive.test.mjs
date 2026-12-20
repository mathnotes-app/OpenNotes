import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ArchiveError, exportLayout, extractionBatches, folderRecords, foldersFromPaths, libraryArchiveName, libraryManifest,
  libraryReadme, parseLibraryManifest, planImport,
} from '../src/services/portable/libraryArchive.ts';
import { LibraryCancelled, LibraryJob } from '../src/services/portable/libraryJob.ts';
import { decideNoteId, mapImportFolders } from '../src/services/portable/importMapping.ts';

const T = '2026-12-01T10:00:00.000Z';
/** A large archive, so the expansion cap only bites in the test that checks it. */
const ARCHIVE_BYTES = 2 ** 40;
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
  const plan = planImport(entries, ARCHIVE_BYTES);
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
    assert.throws(() => planImport([file('n.opennotes/manifest.json'), file(name)], ARCHIVE_BYTES),
      error => error instanceof ArchiveError && error.reason === 'unsafe', name);
  }
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('n.opennotes/body.json', 1, { isSymlink: true })], ARCHIVE_BYTES),
    error => error.reason === 'unsafe');
});

test('size bombs and absurd archives are rejected from declared sizes', () => {
  const limits = {
    maxEntries: 5, maxNotebooks: 1, maxFolders: 5, maxManifestBytes: 100, maxBodyBytes: 950,
    maxEntryBytes: 1000, maxTotalBytes: 1500, maxExpansion: 10, minExpansionAllowance: 100,
  };
  assert.throws(() => planImport(Array.from({ length: 6 }, (_, i) => file(`n${i}.opennotes/manifest.json`)), ARCHIVE_BYTES, limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('n.opennotes/body.json', 1001)], ARCHIVE_BYTES, limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json', 101)], ARCHIVE_BYTES, limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('n.opennotes/body.json', 900), file('n.opennotes/source.pdf', 900)], ARCHIVE_BYTES, limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('a.opennotes/manifest.json'), file('b.opennotes/manifest.json')], ARCHIVE_BYTES, limits), e => e.reason === 'too-large');
  assert.throws(() => planImport([file('n.opennotes/manifest.json', -1)], ARCHIVE_BYTES), e => e.reason === 'too-large');
  // body.json is parsed in memory, so it has its own, smaller cap.
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('n.opennotes/body.json', 960)], ARCHIVE_BYTES, limits), e => e.reason === 'too-large');
});

test('an archive that declares far more data than its own size is rejected as a zip bomb', () => {
  const limits = {
    maxEntries: 50, maxNotebooks: 10, maxFolders: 5, maxManifestBytes: 100, maxBodyBytes: 1000,
    maxEntryBytes: 1000, maxTotalBytes: 100_000, maxExpansion: 10, minExpansionAllowance: 500,
  };
  // Entries that share one compressed stream each declare the full size.
  const shared = Array.from({ length: 5 }, (_, i) => [file(`n${i}.opennotes/manifest.json`, 10), file(`n${i}.opennotes/source.pdf`, 900)]).flat();
  assert.throws(() => planImport(shared, 400, limits), e => e.reason === 'too-large');
  assert.equal(planImport(shared, 460, limits).packages.length, 5);
  // Small archives always get the fixed allowance.
  assert.equal(planImport([file('n.opennotes/manifest.json', 10), file('n.opennotes/body.json', 400)], 1, limits).packages.length, 1);
});

test('archives without notebooks, with duplicates or two libraries are refused', () => {
  assert.throws(() => planImport([file('photo.jpg')], ARCHIVE_BYTES), e => e.reason === 'empty');
  assert.throws(() => planImport([file('n.opennotes/body.json')], ARCHIVE_BYTES), e => e.reason === 'empty');
  assert.throws(() => planImport([file('n.opennotes/manifest.json'), file('N.opennotes/MANIFEST.json')], ARCHIVE_BYTES), e => e.reason === 'malformed');
  assert.throws(() => planImport([file('library.json'), file('x/library.json'), file('n.opennotes/manifest.json')], ARCHIVE_BYTES), e => e.reason === 'malformed');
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
  ], ARCHIVE_BYTES);
  assert.equal(plan.manifestEntry, null);
  assert.equal(plan.packages.length, 1);
  assert.deepEqual([...plan.packages[0].files.values()].sort(), ['body.json', 'manifest.json']);
  assert.deepEqual(plan.packages[0].folderPath, []);
});

test('nested packages inside a package are ignored', () => {
  const plan = planImport([file('A.opennotes/manifest.json'), file('A.opennotes/B.opennotes/manifest.json')], ARCHIVE_BYTES);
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

test('a very deep folder chain maps without overflowing the stack', () => {
  const depth = 50_000;
  const chain = Array.from({ length: depth }, (_, i) => folder(`d${i}`, `D${i}`, i ? `d${i - 1}` : null));
  const result = mapImportFolders(catalog(), chain.reverse(), counter('n'));
  assert.equal(result.create.length, depth);
  assert.equal(result.idMap.get(`d${depth - 1}`), `d${depth - 1}`);
  assert.equal(result.create.find(f => f.id === 'd1').parentId, 'd0');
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

test('library.json written on export parses back to the same folders and notes', () => {
  const folders = [folder('f1', 'School'), folder('f2', 'Math', 'f1'), folder('t', 'Gone', null, { trashedAt: T })];
  const notes = [note('n1', 'Algebra', 'f2'), note('n2', 'In trash folder', 't'), note('n3', 'Root')];
  const layout = exportLayout(notes, folders);
  const written = layout.map((item, index) => ({ item, hasPdf: index !== 2 }));
  const manifest = libraryManifest(written, folders, T, 'OpenNotes 1.4.0');
  const parsed = parseLibraryManifest(JSON.stringify(manifest));
  assert.deepEqual(parsed.folders.map(f => [f.id, f.name, f.parentId]), [['f1', 'School', null], ['f2', 'Math', 'f1']]);
  const byId = Object.fromEntries(parsed.notes.map(n => [n.id, n]));
  assert.equal(byId.n1.folderId, 'f2');
  assert.equal(byId.n1.package, 'Notebooks/School/Math/Algebra.opennotes');
  assert.equal(byId.n1.pdf, 'PDF/School/Math/Algebra.pdf');
  // A note inside a trashed folder is exported at the root, in the paths and in the manifest.
  assert.equal(byId.n2.folderId, null);
  assert.equal(byId.n2.package, 'Notebooks/In trash folder.opennotes');
  const withoutPdf = layout[2].note.id;
  assert.equal(byId[withoutPdf].pdf, undefined);
  assert.match(libraryReadme(T, 'OpenNotes 1.4.0'), /opennotes-format\.md/);
});

test('extraction batches respect package count and byte limits and cover every package once', () => {
  assert.deepEqual(extractionBatches([]), []);
  assert.deepEqual(extractionBatches([1, 1, 1, 1, 1], 2, 100), [[0, 2], [2, 4], [4, 5]]);
  assert.deepEqual(extractionBatches([60, 60, 10, 200, 1], 10, 100), [[0, 1], [1, 3], [3, 4], [4, 5]]);
  const sizes = Array.from({ length: 1000 }, (_, i) => (i * 7919) % 300);
  const batches = extractionBatches(sizes, 37, 2000);
  assert.equal(batches[0][0], 0);
  assert.equal(batches.at(-1)[1], sizes.length);
  for (let i = 1; i < batches.length; i++) assert.equal(batches[i][0], batches[i - 1][1]);
  for (const [from, to] of batches) {
    assert.ok(to - from <= 37);
    const bytes = sizes.slice(from, to).reduce((a, b) => a + b, 0);
    assert.ok(to - from === 1 || bytes <= 2000);
  }
});

test('archive names carry the local date and a .zip extension', () => {
  assert.equal(libraryArchiveName(new Date(2026, 0, 5, 23, 59)), 'OpenNotes Library 2026-01-05.zip');
});

test('a cancelled library job stops at the next step and runs cancel handlers once', () => {
  const job = new LibraryJob();
  const seen = [];
  job.subscribe(state => seen.push(state.phase));
  let interrupted = 0;
  const remove = job.onCancel(() => { interrupted++; });
  job.onCancel(() => { throw new Error('handler failure is contained'); });
  job.report({ phase: 'notebooks', done: 1, total: 3, current: 'A' });
  assert.deepEqual(job.progress, { phase: 'notebooks', done: 1, total: 3, current: 'A' });
  job.cancel();
  job.cancel();
  assert.equal(interrupted, 1);
  assert.throws(() => job.check(), LibraryCancelled);
  assert.throws(() => job.report({ done: 2 }), LibraryCancelled);
  assert.deepEqual(seen, ['notebooks']);
  remove();
});
