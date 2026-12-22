import assert from 'node:assert/strict';
import test from 'node:test';
import { ArchiveError, foldersFromPaths } from '../src/services/portable/libraryArchive.ts';
import { mapImportFolders } from '../src/services/portable/importMapping.ts';
import {
  isOpenNotesArchive, isZipDocument, PDF_ARCHIVE_LIMITS, planPdfArchive,
} from '../src/services/portable/pdfArchive.ts';

const file = (name, size = 1000) => ({ name, size, isDirectory: false, isSymlink: false });
const dir = name => ({ name, size: 0, isDirectory: true, isSymlink: false });
const MB = 1024 * 1024;

function rejects(entries, reason, archiveBytes = 10 * MB, limits) {
  assert.throws(() => planPdfArchive(entries, archiveBytes, limits), error => error instanceof ArchiveError && error.reason === reason);
}

test('a GoodNotes-style library keeps its folders and titles', () => {
  const plan = planPdfArchive([
    dir('GoodNotes/'), dir('GoodNotes/School/'),
    file('GoodNotes/School/Biology.pdf'), file('GoodNotes/School/Math/Algebra 1.PDF'),
    file('GoodNotes/Journal.pdf'),
  ], 10 * MB);
  assert.deepEqual(plan.pdfs.map(pdf => [pdf.title, pdf.folderPath]), [
    ['Journal', ['GoodNotes']],
    ['Biology', ['GoodNotes', 'School']],
    ['Algebra 1', ['GoodNotes', 'School', 'Math']],
  ]);
  assert.equal(plan.skipped, 0);
  assert.equal(plan.totalBytes, 3000);
});

test('PDFs at the top of the archive have no folder', () => {
  const plan = planPdfArchive([file('Lecture.pdf'), file('Notes.pdf')], MB);
  assert.deepEqual(plan.pdfs.map(pdf => pdf.folderPath), [[], []]);
});

test('macOS and Windows clutter is ignored silently; other files are counted as skipped', () => {
  const plan = planPdfArchive([
    file('__MACOSX/School/._Biology.pdf'), file('School/._Biology.pdf'), file('School/.DS_Store'),
    file('.hidden/secret.pdf'), file('School/Thumbs.db'), file('School/desktop.ini'),
    file('School/Biology.pdf'), file('School/Recording.m4a'), file('School/Notes.goodnotes'),
  ], MB);
  assert.deepEqual(plan.pdfs.map(pdf => pdf.entry), ['School/Biology.pdf']);
  assert.equal(plan.skipped, 2);
});

test('names are normalized and capped', () => {
  const long = 'x'.repeat(250);
  const plan = planPdfArchive([file(`  Cafe\u0301   Notes /${long}.pdf`), file('A/.pdf.pdf'), file('B/ .pdf')], MB);
  assert.equal(plan.pdfs.length, 2, 'A hidden file is clutter');
  const cafe = plan.pdfs.find(pdf => pdf.folderPath[0] !== 'B');
  assert.equal(cafe.folderPath[0], 'Caf\u00e9 Notes');
  assert.equal(cafe.title.length, PDF_ARCHIVE_LIMITS.maxNameLength);
  assert.equal(plan.pdfs.find(pdf => pdf.folderPath[0] === 'B').title, '', 'An empty title is named by the app');
  // An over-long path component is refused before anything else.
  assert.throws(() => planPdfArchive([file(`${'y'.repeat(300)}.pdf`)], MB), error => error.reason === 'unsafe');
});

test('zip slip, absolute paths, backslashes and links reject the whole archive', () => {
  rejects([file('School/Biology.pdf'), file('../evil.pdf')], 'unsafe');
  rejects([file('/etc/evil.pdf')], 'unsafe');
  rejects([file('C:/evil.pdf')], 'unsafe');
  rejects([file('School\\..\\evil.pdf')], 'unsafe');
  rejects([file('School/./a.pdf')], 'unsafe');
  rejects([{ ...file('School/link.pdf'), isSymlink: true }], 'unsafe');
  // Even clutter with an unsafe path is not let through.
  rejects([file('__MACOSX/../../evil')], 'unsafe');
});

test('size bombs, entry counts and nesting depth are bounded', () => {
  rejects([file('a.pdf', PDF_ARCHIVE_LIMITS.maxEntryBytes + 1)], 'too-large');
  rejects([file('a.pdf', -1)], 'too-large');
  rejects([file('a.pdf', 1.5)], 'too-large');
  // Declares far more than the archive could hold.
  rejects([file('a.pdf', 80 * MB), file('b.pdf', 80 * MB)], 'too-large', MB);
  const small = { ...PDF_ARCHIVE_LIMITS, maxEntries: 3, maxPdfs: 2, maxDepth: 2 };
  rejects([file('a.pdf'), file('b.pdf'), file('c.txt'), file('d.txt')], 'too-large', MB, small);
  rejects([file('a.pdf'), file('b.pdf'), file('c.pdf')], 'too-large', MB, small);
  rejects([file('1/2/3/deep.pdf')], 'too-large', MB, small);
  assert.equal(planPdfArchive([file('1/2/ok.pdf')], MB, small).pdfs.length, 1);
  rejects([file('a.pdf', 600)], 'too-large', MB, { ...small, maxTotalBytes: 500 });
});

test('duplicate entries and archives without PDFs are refused', () => {
  rejects([file('a.pdf'), file('a.pdf')], 'malformed');
  rejects([file('notes.txt'), file('__MACOSX/._a.pdf')], 'empty');
  rejects([], 'empty');
});

test('an OpenNotes export is recognized and goes to the lossless restore', () => {
  assert.equal(isOpenNotesArchive([file('library.json'), file('PDF/a.pdf')]), true);
  assert.equal(isOpenNotesArchive([file('Export/library.json')]), true);
  assert.equal(isOpenNotesArchive([file('Notebooks/A.opennotes/manifest.json'), file('Notebooks/A.opennotes/body.json')]), true);
  assert.equal(isOpenNotesArchive([file('School/Biology.pdf'), file('School/manifest.json')]), false);
  assert.equal(isOpenNotesArchive([file('__MACOSX/library.json'), file('a.pdf')]), false);
  assert.equal(isOpenNotesArchive([dir('A.opennotes/manifest.json/')]), false);
});

test('picked files are recognized as zips by name or type', () => {
  assert.equal(isZipDocument('Library.ZIP'), true);
  assert.equal(isZipDocument('export', 'application/zip'), true);
  assert.equal(isZipDocument('export', 'application/x-zip-compressed'), true);
  assert.equal(isZipDocument('Biology.pdf', 'application/pdf'), false);
});

test('archive folders are recreated inside the open folder and merge by name', () => {
  const at = '2026-01-01T00:00:00.000Z';
  const catalog = {
    notes: [], deletedNoteIds: {},
    folders: [
      { id: 'open', name: 'Imports', parentId: null, createdAt: at, updatedAt: at },
      { id: 'existing', name: 'School', parentId: 'open', createdAt: at, updatedAt: at },
    ],
  };
  const records = foldersFromPaths([['School', 'Math'], ['Journal']], at);
  let next = 0;
  const mapped = mapImportFolders(catalog, records.folders, () => `new-${++next}`, 'open');
  const id = path => mapped.idMap.get(records.idFor(path));
  assert.equal(id(['School']), 'existing', 'A same-named folder in the open folder is reused');
  const math = mapped.create.find(folder => folder.id === id(['School', 'Math']));
  assert.equal(math.parentId, 'existing');
  const journal = mapped.create.find(folder => folder.id === id(['Journal']));
  assert.equal(journal.parentId, 'open');
  // Without a target the library root is used, as for a restore.
  const atRoot = mapImportFolders(catalog, records.folders, () => `root-${++next}`);
  assert.ok(atRoot.create.every(folder => folder.parentId !== 'open'));
});
