// Imports a library export (.zip) or a single .opennotes package. Every byte
// of the input is untrusted: entry names are vetted by planImport, sizes are
// capped natively during extraction, and each manifest is validated before
// anything reaches the catalog. Notebooks install through the same code as
// iCloud Drive sync.
import * as DocumentPicker from 'expo-document-picker';
import * as FS from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { NoteMetadata } from '../../types/note';
import type { Catalog } from '../catalogStore';
import { noteId } from '../../utils/id';
import { catalogStore } from '../catalogEnv';
import { holdBackgroundPdfWork } from '../exportService';
import { installStagedNotebook, readDriveManifest } from '../iCloudNotebookFiles';
import { deleteNoteFiles, noteIO } from '../notesRepo';
import { decideNoteId, mapImportFolders } from './importMapping';
import {
  ArchiveError, DEFAULT_LIMITS, extractionBatches, foldersFromPaths, LIBRARY_MANIFEST, parseLibraryManifest, planImport,
  type LibraryFolderRecord, type PlannedPackage,
} from './libraryArchive';
import type { LibraryJob } from './libraryJob';
import { ANDROID_ZIP_PICKER_TYPES } from './pdfArchive';
import { cleanStaleTransfers } from './transferCleanup';
import { requirePortableFiles, type PickedImport, type PortableFilesNative } from './portableFilesModule';

export interface LibraryImportResult {
  imported: number;
  /** Notebooks already in the library unchanged. */
  unchanged: number;
  /** Titles (or package names) of notebooks that could not be imported. */
  failed: string[];
}

/** Notebooks installed per catalog write. */
const INSTALL_BATCH = 10;

/** Shows the system picker. Returns null when the user cancels. */
export async function pickLibraryImport(): Promise<PickedImport | null> {
  // The picked copy lands where launch cleanup removes leftovers; let it finish first.
  await cleanStaleTransfers();
  if (Platform.OS === 'ios') {
    const native = requirePortableFiles();
    if (!native.pickImport) throw new Error('This build cannot import libraries. Update OpenNotes.');
    return native.pickImport();
  }
  const result = await DocumentPicker.getDocumentAsync({ type: ANDROID_ZIP_PICKER_TYPES, copyToCacheDirectory: true, multiple: false });
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset?.uri) return null;
  return { uri: asset.uri, directory: asset.uri, name: asset.name, kind: 'zip' };
}

interface StagedPackage {
  /** Staged package directory (file:// URI ending in "/"). */
  stage: string;
  label: string;
  /** Archive folder id for this notebook, before mapping into the library. */
  folderKey: string | null;
}

interface Staging {
  packages: StagedPackage[];
  /** Declared bytes to extract per package, for batching. */
  sizes: number[];
  folders: LibraryFolderRecord[];
  /** Extracts the files of `packages[from..to)`; packages are only on disk after this. */
  extract: (from: number, to: number) => Promise<unknown>;
}

function packageLabel(path: string): string {
  const leaf = path.slice(path.lastIndexOf('/') + 1);
  return leaf.replace(/\.opennotes$/i, '') || leaf;
}

async function stageArchive(native: PortableFilesNative, picked: PickedImport, root: string): Promise<Staging> {
  const entries = await native.zipList(picked.uri, DEFAULT_LIMITS.maxEntries + 1);
  const info = await FS.getInfoAsync(picked.uri);
  if (!info.exists || info.isDirectory) throw new ArchiveError('malformed', 'The archive could not be read');
  const plan = planImport(entries, info.size);
  let manifest = null;
  if (plan.manifestEntry) {
    await native.zipExtract(picked.uri, root, [{ entry: plan.manifestEntry, path: LIBRARY_MANIFEST }], DEFAULT_LIMITS.maxManifestBytes * 64);
    manifest = parseLibraryManifest(await FS.readAsStringAsync(root + LIBRARY_MANIFEST));
  }
  const now = new Date().toISOString();
  const fromPaths = foldersFromPaths(plan.packages.map(item => item.folderPath), now);
  const listed = new Map(manifest?.notes.map(note => [plan.root + note.package, note.folderId]) ?? []);
  // A package the manifest does not list falls back to its folder path.
  const pathFolders = manifest ? plan.packages.filter(item => !listed.has(item.path)).map(item => item.folderPath) : [];
  const extra = manifest ? foldersFromPaths(pathFolders, now) : fromPaths;
  const packages = plan.packages.map((item, index): StagedPackage => ({
    stage: `${root}p${index}/`,
    label: packageLabel(item.path),
    folderKey: listed.has(item.path) ? listed.get(item.path)! : extra.idFor(item.folderPath),
  }));
  const folders = manifest ? [...manifest.folders, ...extra.folders] : fromPaths.folders;
  const sizeOf = new Map(entries.map(entry => [entry.name, entry.size]));
  const sizes = plan.packages.map(item => [...item.files.keys()].reduce((sum, entry) => sum + (sizeOf.get(entry) ?? 0), 0));
  const extract = (from: number, to: number) => {
    const items = plan.packages.slice(from, to).flatMap((item: PlannedPackage, offset) =>
      [...item.files].map(([entry, leaf]) => ({ entry, path: `p${from + offset}/${leaf}` })));
    const bytes = sizes.slice(from, to).reduce((sum, size) => sum + size, 0);
    return native.zipExtract(picked.uri, root, items, bytes);
  };
  return { packages, sizes, folders, extract };
}

async function stageSinglePackage(native: PortableFilesNative, picked: PickedImport, root: string): Promise<Staging> {
  const stage = `${root}p0/`;
  return {
    packages: [{ stage, label: packageLabel(picked.name), folderKey: null }],
    sizes: [0],
    folders: [],
    extract: () => native.stagePackage(picked.uri, stage, DEFAULT_LIMITS.maxTotalBytes),
  };
}

/**
 * Adds an archive's folders under `parentId` (null: the library root) in one
 * catalog write, reusing live folders with the same name and parent. Returns
 * archive folder id -> library folder id, and the ids of folders it created.
 */
export async function createImportFolders(
  records: LibraryFolderRecord[], parentId: string | null = null,
): Promise<{ idMap: Map<string, string>; created: string[] }> {
  let idMap = new Map<string, string>();
  let created: string[] = [];
  await catalogStore.mutate(catalog => {
    const mapped = mapImportFolders(catalog, records, noteId, parentId);
    idMap = mapped.idMap;
    created = mapped.create.map(folder => folder.id);
    return mapped.create.length ? { ...catalog, folders: [...catalog.folders, ...mapped.create] } : null;
  });
  return { idMap, created };
}

interface InstallOutcome { imported: number; unchanged: number; failed: string[] }

/** The JSON files a staged notebook parses in memory must fit their caps first. */
async function checkStagedSizes(stage: string): Promise<void> {
  const trashed = (await FS.readDirectoryAsync(stage)).filter(name => /^trashed-page-[0-9]{1,6}\.json$/.test(name));
  const caps: Array<[string, number]> = [['manifest.json', DEFAULT_LIMITS.maxManifestBytes], ['body.json', DEFAULT_LIMITS.maxBodyBytes],
    ...trashed.map((name): [string, number] => [name, DEFAULT_LIMITS.maxBodyBytes])];
  for (const [name, cap] of caps) {
    const info = await FS.getInfoAsync(stage + name);
    if (info.exists && (info.isDirectory || info.size > cap)) throw new ArchiveError('too-large', `${name} is too large`);
  }
}

/** Installs staged notebooks into the library in one catalog write. */
async function installBatch(items: StagedPackage[], folderIds: Map<string, string>, job: LibraryJob): Promise<InstallOutcome> {
  const outcome: InstallOutcome = { imported: 0, unchanged: 0, failed: [] };
  const added: NoteMetadata[] = [];
  try {
    await noteIO.enqueue(() => catalogStore.mutate(async catalog => installInto(catalog)));
  } catch (error) {
    // The catalog never listed these notes, so their files would be orphaned.
    for (const note of added) {
      await deleteNoteFiles(note.id).catch(cleanup => console.warn('[libraryImport] cleanup failed', cleanup));
    }
    throw error;
  }
  return outcome;

  async function installInto(catalog: Catalog): Promise<Catalog | null> {
    const reserved = new Set<string>();
    for (const item of items) {
      if (job.cancelled) break;
      try {
        await checkStagedSizes(item.stage);
        const manifest = await readDriveManifest(item.stage);
        const decision = decideNoteId(catalog, manifest.note, reserved, noteId);
        if (decision.kind === 'skip') {
          outcome.unchanged++;
          continue;
        }
        let installed: NoteMetadata;
        try {
          installed = await installStagedNotebook(item.stage, manifest, decision.id, { trashedPages: true });
        } catch (error) {
          // The id is new to this library, so these files belong to the failed install only.
          await deleteNoteFiles(decision.id).catch(cleanup => console.warn('[libraryImport] cleanup failed', cleanup));
          throw error;
        }
        const folderId = item.folderKey ? folderIds.get(item.folderKey) ?? null : null;
        added.push({ ...installed, folderId, thumbnailUri: null, thumbnailVersion: undefined });
        outcome.imported++;
      } catch (error) {
        console.warn('[libraryImport] notebook not imported', item.label, error instanceof Error ? error.message : error);
        outcome.failed.push(item.label);
      }
    }
    return added.length ? { ...catalog, notes: [...added, ...catalog.notes] } : null;
  }
}

/**
 * Imports everything in `picked`. Notebooks that are already in the library
 * unchanged are skipped; one that collides with a different note arrives as a
 * copy. Throws ArchiveError for unusable archives and LibraryCancelled on cancel.
 * The picked copy is deleted afterwards.
 */
export async function importLibrary(picked: PickedImport, job: LibraryJob): Promise<LibraryImportResult> {
  const native = requirePortableFiles();
  if (!FS.cacheDirectory) throw new Error('Temporary storage is unavailable');
  await cleanStaleTransfers();
  const release = holdBackgroundPdfWork();
  const root = `${FS.cacheDirectory}library-import-${Date.now()}/`;
  const result: LibraryImportResult = { imported: 0, unchanged: 0, failed: [] };
  try {
    job.report({ phase: 'preparing' });
    await FS.makeDirectoryAsync(root, { intermediates: true });
    const staging = picked.kind === 'package'
      ? await stageSinglePackage(native, picked, root)
      : await stageArchive(native, picked, root);
    job.check();
    const { idMap: folderIds } = await createImportFolders(staging.folders);
    const total = staging.packages.length;
    for (const [from, to] of extractionBatches(staging.sizes)) {
      job.report({ phase: 'notebooks', done: from, total, current: staging.packages[from].label });
      await staging.extract(from, to);
      for (let start = from; start < to; start += INSTALL_BATCH) {
        const items = staging.packages.slice(start, Math.min(to, start + INSTALL_BATCH));
        job.report({ phase: 'notebooks', done: start, total, current: items[0].label });
        const outcome = await installBatch(items, folderIds, job);
        result.imported += outcome.imported;
        result.unchanged += outcome.unchanged;
        result.failed.push(...outcome.failed);
        for (const item of items) await FS.deleteAsync(item.stage, { idempotent: true });
        job.check();
      }
    }
    job.report({ phase: 'finishing', done: total, current: '' });
    return result;
  } finally {
    await FS.deleteAsync(root, { idempotent: true });
    await FS.deleteAsync(picked.directory, { idempotent: true }).catch(error =>
      console.warn('[libraryImport] picked copy not removed', error));
    release();
  }
}
