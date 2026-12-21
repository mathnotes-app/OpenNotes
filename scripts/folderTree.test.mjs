import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as folderTree from '../src/services/folderTree.ts';
import { createCatalogStore, parseCatalog } from '../src/services/catalogStore.ts';
import {
  BACKUP_CATALOG_NAME,
  BACKUP_MANIFEST_NAME,
  mergeBackupCatalog,
  restoreFromBackup,
  syncBackup,
} from '../src/services/backupEngine.ts';
import {
  descendantFolderIds,
  directContentCounts,
  FolderHierarchyError,
  flattenFolderTree,
  folderPath,
  listTrashEntries,
  recursiveContentCounts,
  repairFolderHierarchy,
  trashBundle,
  withFolderCreated,
  withFolderMoved,
  withFolderTrashed,
  withFoldersPurged,
  withNoteMoved,
  withTrashRestored,
} from '../src/services/folderTree.ts';

const T0 = '2026-01-01T00:00:00.000Z';
const NOW = '2026-02-01T00:00:00.000Z';

function folder(id, parentId = null, extra = {}) {
  return { id, name: `Folder ${id}`, parentId, createdAt: T0, updatedAt: T0, ...extra };
}

function note(id, folderId = null, extra = {}) {
  return {
    id, title: `Note ${id}`, folderId, createdAt: T0, updatedAt: T0,
    backgroundType: 'plain', pdfUri: null, thumbnailUri: null, ...extra,
  };
}

function catalog(folders, notes = []) {
  return { version: 1, folders, notes, deletedNoteIds: {} };
}

/** school > math > algebra, school > art; plus top-level work. */
function nested() {
  return catalog(
    [folder('school'), folder('math', 'school'), folder('algebra', 'math'), folder('art', 'school'), folder('work')],
    [note('n-school', 'school'), note('n-math', 'math'), note('n-algebra', 'algebra'), note('n-root'), note('n-work', 'work')],
  );
}

const byId = (list, id) => list.find((item) => item.id === id);

// Migration

test('legacy folders without parentId migrate to top-level, and re-parsing is idempotent', () => {
  const legacy = JSON.stringify({
    version: 1, deletedNoteIds: {},
    folders: [{ id: 'a', name: 'A', createdAt: T0, updatedAt: T0 }, { id: 'b', name: 'B', createdAt: T0, updatedAt: T0 }],
    notes: [note('n1', 'a')],
  });
  const once = parseCatalog(legacy);
  assert.deepEqual(once.folders.map((f) => f.parentId), [null, null]);
  assert.equal(once.notes[0].folderId, 'a');
  const twice = parseCatalog(JSON.stringify(once));
  assert.deepEqual(twice, once);
});

test('nested parentIds survive serialization; a self-parent is treated as top-level', () => {
  const parsed = parseCatalog(JSON.stringify(catalog([folder('p'), folder('c', 'p'), folder('self', 'self')])));
  assert.equal(byId(parsed.folders, 'c').parentId, 'p');
  assert.equal(byId(parsed.folders, 'self').parentId, null);
});

// Tree queries

test('descendants, path, and tree flattening follow arbitrary depth', () => {
  const { folders } = nested();
  assert.deepEqual([...descendantFolderIds(folders, 'school')].sort(), ['algebra', 'art', 'math']);
  assert.deepEqual(folderPath(folders, 'algebra').map((f) => f.id), ['school', 'math', 'algebra']);
  assert.deepEqual(
    flattenFolderTree(folders).map(({ folder: f, depth }) => `${depth}:${f.id}`),
    ['0:school', '1:math', '2:algebra', '1:art', '0:work'],
  );
});

test('tree queries terminate on corrupt parent cycles and still list every folder', () => {
  const folders = [folder('x', 'y'), folder('y', 'x')];
  assert.deepEqual([...descendantFolderIds(folders, 'x')], ['y']);
  assert.deepEqual(folderPath(folders, 'x').map((f) => f.id), ['y', 'x']);
  assert.deepEqual(flattenFolderTree(folders).map((r) => r.folder.id).sort(), ['x', 'y']);
});

test('direct counts include subfolders and notes; recursive counts cover every depth', () => {
  const c = nested();
  const direct = directContentCounts(c.folders, c.notes);
  assert.deepEqual(direct.get('school'), { notes: 1, folders: 2 });
  assert.deepEqual(direct.get('algebra'), { notes: 1, folders: 0 });
  assert.deepEqual(recursiveContentCounts(c.folders, c.notes, 'school'), { notes: 3, folders: 3 });
});

// Create and move

test('creating a folder inside a live parent works; inside a trashed parent is refused', () => {
  const c = nested();
  const created = withFolderCreated(c, folder('new', 'algebra'));
  assert.equal(byId(created.folders, 'new').parentId, 'algebra');
  const trashed = withFolderTrashed(c, 'math', 'trash-contents', NOW);
  assert.throws(() => withFolderCreated(trashed, folder('new', 'algebra')), FolderHierarchyError);
});

test('a folder cannot move into itself or any descendant', () => {
  const c = nested();
  for (const target of ['school', 'math', 'algebra', 'art']) {
    assert.throws(() => withFolderMoved(c, 'school', target, NOW), (e) => e instanceof FolderHierarchyError && e.reason === 'cycle');
  }
});

test('a valid move re-parents the folder with its whole subtree', () => {
  const moved = withFolderMoved(nested(), 'math', 'work', NOW);
  assert.equal(byId(moved.folders, 'math').parentId, 'work');
  assert.equal(byId(moved.folders, 'algebra').parentId, 'math');
  assert.deepEqual(folderPath(moved.folders, 'algebra').map((f) => f.id), ['work', 'math', 'algebra']);
  assert.equal(byId(moved.folders, 'math').updatedAt, NOW);
});

test('moving to the current parent is a no-op; moving to a missing or trashed folder is refused', () => {
  const c = nested();
  assert.equal(withFolderMoved(c, 'math', 'school', NOW), null);
  assert.throws(() => withFolderMoved(c, 'math', 'ghost', NOW), (e) => e.reason === 'missing-target');
  const trashed = withFolderTrashed(c, 'work', 'keep-contents', NOW);
  assert.throws(() => withFolderMoved(trashed, 'math', 'work', NOW), (e) => e.reason === 'missing-target');
  assert.throws(() => withFolderMoved(c, 'ghost', null, NOW), (e) => e.reason === 'missing-folder');
});

test('notes move between nested folders, and never into a trashed folder', () => {
  const c = nested();
  const moved = withNoteMoved(c, 'n-root', 'algebra', NOW);
  assert.equal(byId(moved.notes, 'n-root').folderId, 'algebra');
  const trashed = withFolderTrashed(c, 'work', 'keep-contents', NOW);
  assert.throws(() => withNoteMoved(trashed, 'n-root', 'work', NOW), FolderHierarchyError);
});

// Delete, Trash, restore, purge

test('deleting a folder but keeping contents moves its notes and subfolders up one level', () => {
  const c = withFolderTrashed(nested(), 'math', 'keep-contents', NOW);
  assert.equal(byId(c.folders, 'math').trashedAt, NOW);
  assert.equal(byId(c.folders, 'algebra').parentId, 'school');
  assert.equal(byId(c.folders, 'algebra').trashedAt, undefined);
  assert.equal(byId(c.notes, 'n-math').folderId, 'school');
  assert.equal(byId(c.notes, 'n-math').trashedAt, undefined);
  assert.deepEqual(listTrashEntries(c), [{ id: 'math', title: 'Folder math', folder: true, noteCount: 0, folderCount: 0 }]);
});

test('deleting a folder with contents trashes the whole subtree as one Trash entry', () => {
  const c = withFolderTrashed(nested(), 'school', 'trash-contents', NOW);
  for (const id of ['school', 'math', 'algebra', 'art']) assert.equal(byId(c.folders, id).trashedAt, NOW);
  for (const id of ['n-school', 'n-math', 'n-algebra']) assert.equal(byId(c.notes, id).trashedAt, NOW);
  assert.equal(byId(c.notes, 'n-root').trashedAt, undefined);
  assert.deepEqual(listTrashEntries(c), [{ id: 'school', title: 'Folder school', folder: true, noteCount: 3, folderCount: 3 }]);
});

test('restoring a trashed subtree returns everything to its original place', () => {
  const original = nested();
  const restored = withTrashRestored(withFolderTrashed(original, 'math', 'trash-contents', NOW), { id: 'math', folder: true });
  assert.deepEqual(restored.folders, original.folders);
  assert.deepEqual(restored.notes, original.notes);
  assert.deepEqual(listTrashEntries(restored), []);
});

test('restore goes to the library root when the original parent is gone or still in Trash', () => {
  let c = withFolderTrashed(nested(), 'algebra', 'trash-contents', '2026-02-01T00:00:00.000Z');
  c = withFolderTrashed(c, 'school', 'trash-contents', '2026-02-02T00:00:00.000Z');
  // Two independent entries: the earlier algebra subtree and the later school subtree.
  assert.deepEqual(listTrashEntries(c).map((e) => e.id).sort(), ['algebra', 'school']);
  const algebraBack = withTrashRestored(c, { id: 'algebra', folder: true });
  assert.equal(byId(algebraBack.folders, 'algebra').parentId, null);
  assert.equal(byId(algebraBack.notes, 'n-algebra').folderId, 'algebra');
  assert.equal(byId(algebraBack.notes, 'n-algebra').trashedAt, undefined);
  // A note trashed on its own returns to the root when its folder is in Trash.
  const withNote = withFolderTrashed({ ...nested(), notes: nested().notes.map((n) => n.id === 'n-work' ? { ...n, trashedAt: T0 } : n) },
    'work', 'keep-contents', NOW);
  const noteBack = withTrashRestored(withNote, { id: 'n-work', folder: false });
  assert.equal(byId(noteBack.notes, 'n-work').folderId, null);
});

test('purging a folder bundle removes it and re-roots items that were trashed separately inside it', () => {
  let c = { ...nested(), notes: nested().notes.map((n) => n.id === 'n-algebra' ? { ...n, trashedAt: T0 } : n) };
  c = withFolderTrashed(c, 'school', 'trash-contents', NOW);
  const bundle = trashBundle(c, 'school');
  assert.deepEqual([...bundle.folderIds].sort(), ['algebra', 'art', 'math', 'school']);
  assert.deepEqual([...bundle.noteIds].sort(), ['n-math', 'n-school']);
  // trash.ts deletes the bundle notes (files + tombstones) before purging folders.
  c = { ...c, notes: c.notes.filter((n) => !bundle.noteIds.has(n.id)) };
  const purged = withFoldersPurged(c, bundle.folderIds);
  assert.deepEqual(purged.folders.map((f) => f.id), ['work']);
  assert.equal(byId(purged.notes, 'n-algebra').folderId, null);
  assert.deepEqual(listTrashEntries(purged), [{ id: 'n-algebra', title: 'Note n-algebra', folder: false }]);
});

// Load-time repair

test('repair re-roots dangling parents, cycles, and live items stranded in a trashed folder', () => {
  const damaged = catalog(
    [folder('orphan', 'ghost'), folder('x', 'y'), folder('y', 'x'), folder('dead', null, { trashedAt: NOW }), folder('alive', 'dead'), folder('ok', 'alive')],
    [note('stranded', 'dead'), note('trashed-with', 'dead', { trashedAt: NOW })],
  );
  const { catalog: fixed, changed } = repairFolderHierarchy(damaged);
  assert.equal(changed, true);
  assert.equal(byId(fixed.folders, 'orphan').parentId, null);
  assert.ok([byId(fixed.folders, 'x').parentId, byId(fixed.folders, 'y').parentId].includes(null));
  assert.equal(flattenFolderTree(fixed.folders).length, 6);
  assert.equal(byId(fixed.folders, 'alive').parentId, null);
  assert.equal(byId(fixed.folders, 'ok').parentId, 'alive');
  assert.equal(byId(fixed.notes, 'stranded').folderId, null);
  assert.equal(byId(fixed.notes, 'trashed-with').folderId, 'dead');
  assert.equal(repairFolderHierarchy(fixed).changed, false);
  assert.equal(repairFolderHierarchy(nested()).changed, false);
});

test('a hostile catalog with a very deep chain and a long cycle loads fast and renders without overflowing', () => {
  const chain = Array.from({ length: 50000 }, (_, i) => folder(`c${i}`, i ? `c${i - 1}` : null));
  const loop = Array.from({ length: 10000 }, (_, i) => folder(`l${i}`, `l${(i + 1) % 10000}`));
  const started = Date.now();
  const { catalog: fixed } = repairFolderHierarchy(catalog([...chain, ...loop]));
  assert.ok(Date.now() - started < 2000, 'repair must stay linear');
  assert.equal(fixed.folders.filter((f) => f.id.startsWith('l') && f.parentId === null).length, 1, 'one break per cycle');
  const rows = flattenFolderTree(fixed.folders);
  assert.equal(rows.length, 60000);
  assert.equal(rows.find((r) => r.folder.id === 'c49999').depth, 49999);
  assert.equal(folderPath(fixed.folders, 'c49999').length, 50000);
});

function memoryCatalogEnv(raw) {
  const kv = new Map();
  const env = {
    file: raw,
    kv: {
      async getItem(k) { return kv.get(k) ?? null; },
      async getAllKeys() { return [...kv.keys()]; },
      async multiGet(keys) { return keys.map((k) => [k, kv.get(k) ?? null]); },
      async multiSet(pairs) { for (const [k, v] of pairs) kv.set(k, v); },
      async multiRemove(keys) { for (const k of keys) kv.delete(k); },
    },
    async readCatalogFile() { return env.file; },
    async writeCatalogFile(json) { env.file = json; return true; },
    async preserveCorruptCatalogFile() {},
    async listBodyIds() { return []; },
    async bodyModifiedAt() { return null; },
    async readBodyPreview() { return null; },
    async pdfExistsForNote() { return false; },
    pdfUriForNote(id) { return `file:///pdfs/${id}.pdf`; },
    now() { return NOW; },
    warn() {},
  };
  return env;
}

test('the catalog store migrates a legacy catalog on load and persists the repaired hierarchy once', async () => {
  const legacy = JSON.stringify({
    version: 1, deletedNoteIds: {},
    folders: [{ id: 'a', name: 'A', createdAt: T0, updatedAt: T0 }, folder('b', 'missing')],
    notes: [note('n1', 'a'), note('n2', 'b')],
  });
  const env = memoryCatalogEnv(legacy);
  const loaded = await createCatalogStore(env).getCatalog();
  assert.deepEqual(loaded.folders.map((f) => [f.id, f.parentId]), [['a', null], ['b', null]]);
  assert.deepEqual(loaded.notes.map((n) => n.folderId), ['a', 'b']);
  const persisted = env.file;
  assert.deepEqual(parseCatalog(persisted).folders, loaded.folders);
  // Reloading the migrated file changes nothing.
  const again = await createCatalogStore(env).getCatalog();
  assert.deepEqual(again, loaded);
  assert.equal(env.file, persisted);
});

// Backup round trip

function backupEnv({ local = {}, backup = {}, localCatalog = null } = {}) {
  const localFiles = new Map(Object.entries(local));
  const backupFiles = new Map(Object.entries(backup));
  const env = {
    localFiles, backupFiles, localCatalog,
    async getContainerDir() { return '/icloud'; },
    async isEnabled() { return true; },
    async readLocalCatalog() { return env.localCatalog; },
    async writeLocalCatalog(raw) { env.localCatalog = raw; return true; },
    async listLocalDataFiles() { return [...localFiles].map(([rel, f]) => ({ rel, size: f.length, mtimeMs: 1 })); },
    async localFileExists(rel) { return localFiles.has(rel); },
    async copyLocalToBackup(rel, dir) { backupFiles.set(`${dir}/${rel}`, localFiles.get(rel)); return true; },
    async copyBackupToLocal(dir, rel) { localFiles.set(rel, backupFiles.get(`${dir}/${rel}`)); return true; },
    async readBackupFile(abs) { return backupFiles.get(abs) ?? null; },
    async writeBackupFileAtomic(abs, contents) { backupFiles.set(abs, contents); return true; },
    async deleteBackupFile(abs) { backupFiles.delete(abs); },
    async listBackupDataFiles(dir) {
      return [...backupFiles.keys()]
        .filter((abs) => abs.startsWith(`${dir}/`) && !abs.endsWith(BACKUP_MANIFEST_NAME) && !abs.endsWith(BACKUP_CATALOG_NAME))
        .map((abs) => abs.slice(dir.length + 1));
    },
    async ensureDownloaded(abs) { return backupFiles.has(abs); },
    now() { return 1; },
    warn() {},
  };
  return env;
}

test('backup and restore round-trip the folder hierarchy and trashed subtrees', async () => {
  const source = withFolderTrashed(nested(), 'art', 'trash-contents', NOW);
  const local = Object.fromEntries(source.notes.map((n) => [`notebook-bodies/${n.id}.body`, `body-${n.id}`]));
  const device = backupEnv({ local, localCatalog: JSON.stringify(source) });
  assert.equal((await syncBackup(device)).status, 'ok');

  const fresh = backupEnv({ backup: Object.fromEntries(device.backupFiles) });
  assert.equal((await restoreFromBackup(fresh)).status, 'ok');
  const restored = parseCatalog(fresh.localCatalog);
  assert.deepEqual(
    flattenFolderTree(restored.folders).map(({ folder: f, depth }) => `${depth}:${f.id}`),
    flattenFolderTree(source.folders).map(({ folder: f, depth }) => `${depth}:${f.id}`),
  );
  assert.equal(byId(restored.folders, 'art').trashedAt, NOW);
  assert.deepEqual(listTrashEntries(restored), listTrashEntries(source));
  assert.deepEqual(restored.notes.map((n) => [n.id, n.folderId]), source.notes.map((n) => [n.id, n.folderId]));
});

test('a merged backup folder whose parent is absent locally is re-rooted by the store on load', async () => {
  const backupCatalog = JSON.stringify(catalog([folder('child', 'parent-only-in-old-catalog')], [note('n', 'child')]));
  const merged = mergeBackupCatalog(null, backupCatalog);
  assert.equal(byId(merged.folders, 'child').parentId, 'parent-only-in-old-catalog');
  const loaded = await createCatalogStore(memoryCatalogEnv(JSON.stringify(merged))).getCatalog();
  assert.equal(byId(loaded.folders, 'child').parentId, null);
  assert.equal(byId(loaded.notes, 'n').folderId, 'child');
});

test('permanently deleting a trashed folder removes its notes and folders in one catalog write', async () => {
  const source = ts.transpileModule(readFileSync(new URL('../src/services/trash.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  let current = withFolderTrashed(nested(), 'math', 'trash-contents', NOW);
  const writes = [];
  const exports = {};
  vm.runInNewContext(source, { exports, require: (name) => ({
    './catalogEnv': { catalogStore: { getCatalog: async () => current } },
    './folderTree': folderTree,
    './notesRepo': {
      deleteNote: async () => assert.fail('a bundle purge must not delete notes one by one'),
      // Mirrors notesRepo.deleteNotes: one mutation drops the notes, then applies the extra change.
      deleteNotes: async (ids, alsoApply) => {
        writes.push([...ids].sort());
        const next = { ...current, notes: current.notes.filter((n) => !ids.includes(n.id)) };
        current = alsoApply(next) ?? next;
      },
    },
  })[name] });
  await exports.changeTrash({ id: 'math', folder: true }, true);
  assert.deepEqual(writes, [['n-algebra', 'n-math']]);
  assert.deepEqual(current.folders.map((f) => f.id).sort(), ['art', 'school', 'work']);
  assert.deepEqual(listTrashEntries(current), []);
});

test('breadcrumbs appear from depth 2 and leave out the open folder', () => {
  const at = '2026-01-01T00:00:00.000Z';
  const f = (id, parentId) => ({ id, name: id.toUpperCase(), parentId, createdAt: at, updatedAt: at });
  const folders = [f('school', null), f('math', 'school'), f('algebra', 'math')];
  const { breadcrumbAncestors, folderPath: pathOf } = folderTree;
  assert.deepEqual(breadcrumbAncestors(pathOf(folders, 'school')), [], 'A top-level folder relies on its back button');
  assert.deepEqual(breadcrumbAncestors(pathOf(folders, 'math')).map(folder => folder.id), ['school']);
  assert.deepEqual(breadcrumbAncestors(pathOf(folders, 'algebra')).map(folder => folder.id), ['school', 'math']);
  assert.deepEqual(breadcrumbAncestors([]), []);
  assert.deepEqual(breadcrumbAncestors(pathOf(folders, 'missing')), []);
});
