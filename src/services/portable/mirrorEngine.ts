// Keeps one PDF per live note in each enabled destination. The environment is
// injected so every rename, move, trash and failure path runs under
// `node --test`; mirrorEnv.ts wires the real file systems and PDF export.
import type { FolderMetadata, NoteMetadata } from '../../types/note';
import { pathKey } from './fileNames.ts';
import {
  contentKey, parentDirectories, parseManifest, planMirror, sameIdentity,
  type FileIdentity, type MirrorAction, type MirrorEntry, type MirrorManifest,
} from './mirrorPlan.ts';

export type DestinationErrorCode = 'permission' | 'missing' | 'full' | 'unavailable' | 'io';

/** A failure of the destination itself. It stops that destination's run. */
export class DestinationError extends Error {
  readonly code: DestinationErrorCode;
  constructor(code: DestinationErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'DestinationError';
    this.code = code;
  }
}

export class MirrorCancelled extends Error {
  constructor() { super('PDF mirror cancelled'); this.name = 'MirrorCancelled'; }
}

export interface WriteResult { identity: FileIdentity; createdDirectories: string[] }

export interface MirrorDestination {
  /** Manifest identity: a different folder or account starts a fresh manifest. */
  key: string;
  stat(path: string): Promise<FileIdentity | null>;
  /** Creates parent directories as needed and replaces any file at `path`. */
  write(path: string, sourceUri: string): Promise<WriteResult>;
  /** Fails without changing anything unless the source still matches `expected`. */
  move(from: string, to: string, expected: FileIdentity): Promise<WriteResult>;
  /** Deletes only when the file still matches `expected`; returns whether it did. */
  remove(path: string, expected: FileIdentity): Promise<boolean>;
  /** Deletes the directory only when it is empty; returns whether it did. */
  removeEmptyDirectory(path: string): Promise<boolean>;
}

export interface MirrorStatus {
  lastSyncAt: string | null;
  error: DestinationErrorCode | null;
  /** Notes whose PDF could not be rendered, by title. */
  failedNotes: string[];
  /** Files that were changed outside OpenNotes and are now left alone. */
  keptEdited: string[];
  /** Notes still waiting for a PDF when the last run ended. */
  remaining: number;
}

export interface MirrorRecord { manifest: MirrorManifest; status: MirrorStatus }

export interface MirrorEnv {
  readLibrary(): Promise<{ notes: NoteMetadata[]; folders: FolderMetadata[] }>;
  /** Changes whenever the note's saved body changes. */
  bodyStamp(noteId: string): Promise<string>;
  /** Renders the saved note to a temporary PDF file and returns its URI. */
  exportPdf(note: NoteMetadata, isCancelled: () => boolean): Promise<string>;
  discard(uri: string): Promise<void>;
  loadRecord(key: string): Promise<string | null>;
  saveRecord(key: string, raw: string): Promise<void>;
  now(): string;
}

export function emptyStatus(): MirrorStatus {
  return { lastSyncAt: null, error: null, failedNotes: [], keptEdited: [], remaining: 0 };
}

export function parseRecord(raw: string | null): MirrorRecord {
  let value: Partial<MirrorRecord> | null = null;
  try { value = raw ? JSON.parse(raw) as Partial<MirrorRecord> : null; } catch { value = null; }
  const status = value?.status;
  const strings = (list: unknown) => Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : [];
  return {
    manifest: parseManifest(value?.manifest ? JSON.stringify(value.manifest) : null),
    status: {
      lastSyncAt: typeof status?.lastSyncAt === 'string' ? status.lastSyncAt : null,
      error: typeof status?.error === 'string' ? status.error as DestinationErrorCode : null,
      failedNotes: strings(status?.failedNotes),
      keptEdited: strings(status?.keptEdited),
      remaining: Number.isSafeInteger(status?.remaining) ? status!.remaining : 0,
    },
  };
}

type Step = 'done' | 'replan' | 'defer';

const identityOf = (file: FileIdentity): FileIdentity => ({ size: file.size, modified: file.modified });

/** State shared by every destination in one run, so a note renders once. */
export interface RunContext {
  isCancelled: () => boolean;
  rendered: Map<string, string>;
  /** noteId -> content that failed to render; not retried until it changes. */
  failed: Map<string, string>;
  /** The library as this run sees it, read once for every destination. */
  library?: Promise<RunLibrary>;
}

export interface RunLibrary {
  live: NoteMetadata[];
  folders: FolderMetadata[];
  /** noteId -> content key of every live note. */
  contents: Map<string, string>;
}

const STAMP_CHUNK = 16;

async function readRunLibrary(env: MirrorEnv): Promise<RunLibrary> {
  const { notes, folders } = await env.readLibrary();
  const live = notes.filter(note => !note.trashedAt);
  const contents = new Map<string, string>();
  for (let start = 0; start < live.length; start += STAMP_CHUNK) {
    const chunk = live.slice(start, start + STAMP_CHUNK);
    const stamps = await Promise.all(chunk.map(note => env.bodyStamp(note.id)));
    chunk.forEach((note, index) => contents.set(note.id, contentKey(note, stamps[index])));
  }
  return { live, folders, contents };
}

/** Manifest saves between writes are throttled; a lost save only costs redundant work. */
const SAVE_INTERVAL_MS = 2000;

export async function syncDestination(env: MirrorEnv, destination: MirrorDestination, context: RunContext): Promise<MirrorStatus> {
  const record = parseRecord(await env.loadRecord(destination.key));
  const { manifest } = record;
  context.library ??= readRunLibrary(env);
  const { live, folders, contents } = await context.library;
  const byId = new Map(live.map(note => [note.id, note]));
  const blocked = new Set<string>();
  const keptEdited = new Set(record.status.keptEdited);
  let lastSave = 0;
  const save = async () => {
    await env.saveRecord(destination.key, JSON.stringify({ manifest, status: record.status }));
    lastSave = Date.now();
  };
  const saveSoon = async () => { if (Date.now() - lastSave >= SAVE_INTERVAL_MS) await save(); };
  /** Whether the file at a pending path is still the one OpenNotes was writing. */
  const ownsPending = (noteId: string, path: string, current: FileIdentity): boolean => {
    if (manifest.pending[noteId] !== path) return false;
    const left = manifest.partial[noteId];
    return !left || sameIdentity(left, current);
  };
  const clearPending = (noteId: string) => {
    delete manifest.pending[noteId];
    delete manifest.partial[noteId];
  };

  /** The note whose recorded file sits at `path` (OpenNotes owns it), if any. */
  const ownerOf = (path: string): string | undefined => {
    const key = pathKey(path);
    for (const [id, entry] of Object.entries(manifest.entries)) if (pathKey(entry.path) === key) return id;
    return undefined;
  };

  const recordDirectories = (created: string[]) => {
    for (const directory of created) if (!manifest.directories.includes(directory)) manifest.directories.push(directory);
  };

  async function removeOwned(noteId: string, entry: MirrorEntry): Promise<void> {
    const current = await destination.stat(entry.path);
    if (current && sameIdentity(entry, current)) {
      if (!await destination.remove(entry.path, identityOf(entry))) keptEdited.add(entry.path);
    } else if (current) {
      keptEdited.add(entry.path);
    }
    if (manifest.entries[noteId] === entry) delete manifest.entries[noteId];
  }

  async function occupied(noteId: string, path: string, deferred: boolean): Promise<Step | null> {
    const current = await destination.stat(path);
    if (!current || ownsPending(noteId, path, current)) return null;
    const owner = ownerOf(path);
    if (owner && owner !== noteId) {
      // Another note's PDF is still here; it moves away later in this plan.
      return deferred ? 'replan' : 'defer';
    }
    blocked.add(pathKey(path));
    return 'replan';
  }

  async function render(note: NoteMetadata, content: string): Promise<string> {
    const key = `${note.id}\n${content}`;
    const existing = context.rendered.get(key);
    if (existing) return existing;
    const uri = await env.exportPdf(note, context.isCancelled);
    context.rendered.set(key, uri);
    return uri;
  }

  /**
   * Remembers exactly what a failed write left behind, so a file someone puts
   * at that path later is never mistaken for it.
   */
  async function recordFailedWrite(noteId: string, path: string): Promise<void> {
    let left: FileIdentity | null;
    try {
      left = await destination.stat(path);
    } catch {
      // The destination itself is failing; the pending path stays owned as is.
      return;
    }
    if (left) manifest.partial[noteId] = identityOf(left);
    else clearPending(noteId);
    await save().catch(() => undefined);
  }

  async function apply(action: MirrorAction, deferred: boolean): Promise<Step> {
    if (action.kind === 'remove') {
      await removeOwned(action.noteId, action.entry);
      await saveSoon();
      return 'done';
    }
    if (action.kind === 'move') {
      const { from, path, noteId } = action;
      if (pathKey(from.path) !== pathKey(path)) {
        const step = await occupied(noteId, path, deferred);
        if (step === 'replan' && deferred && ownerOf(path) !== undefined) {
          // A cycle of renames: free this note's old slot, then render it anew.
          await removeOwned(noteId, from);
          await save();
          return 'replan';
        }
        if (step) return step;
      }
      const source = await destination.stat(from.path);
      if (!sameIdentity(from, source)) {
        if (source) keptEdited.add(from.path);
        delete manifest.entries[noteId];
        await save();
        return 'replan';
      }
      const moved = await destination.move(from.path, path, identityOf(from));
      recordDirectories(moved.createdDirectories);
      manifest.entries[noteId] = { ...from, path, ...moved.identity };
      // Saved at once: a lost move would leave the moved file unowned.
      await save();
      return 'done';
    }
    const { noteId, path, content, replacing } = action;
    const note = byId.get(noteId)!;
    if (context.failed.get(noteId) === content) return 'done';
    const target = await destination.stat(path);
    const replacingHere = replacing && pathKey(replacing.path) === pathKey(path);
    if (target && !ownsPending(noteId, path, target) && !(replacingHere && sameIdentity(replacing, target))) {
      if (replacingHere) {
        // Edited outside OpenNotes: keep the edit, write the update beside it.
        keptEdited.add(replacing.path);
        delete manifest.entries[noteId];
        blocked.add(pathKey(path));
        await save();
        return 'replan';
      }
      const step = await occupied(noteId, path, deferred);
      if (step) return step;
    }
    let uri: string;
    try {
      uri = await render(note, content);
    } catch (error) {
      if (context.isCancelled()) throw new MirrorCancelled();
      if (error instanceof DestinationError) throw error;
      context.failed.set(noteId, content);
      return 'done';
    }
    if (context.isCancelled()) throw new MirrorCancelled();
    manifest.pending[noteId] = path;
    delete manifest.partial[noteId];
    await save();
    let written: WriteResult;
    try {
      written = await destination.write(path, uri);
    } catch (error) {
      await recordFailedWrite(noteId, path);
      throw error;
    }
    recordDirectories(written.createdDirectories);
    manifest.entries[noteId] = { path, content, ...written.identity };
    clearPending(noteId);
    keptEdited.delete(path);
    if (replacing && !replacingHere) await removeOwned(noteId, replacing);
    // Saved at once: an unsaved write would leave the new file unowned.
    await save();
    return 'done';
  }

  const budget = live.length * 3 + Object.keys(manifest.entries).length * 2 + 10;
  for (let pass = 0; pass < budget; pass++) {
    const plan = planMirror({ notes: live, folders, manifest, contents, blocked });
    const queue = plan.actions.map(action => ({ action, deferred: false }));
    let replan = false;
    while (queue.length) {
      if (context.isCancelled()) throw new MirrorCancelled();
      const item = queue.shift()!;
      const step = await apply(item.action, item.deferred);
      if (step === 'defer') queue.push({ action: item.action, deferred: true });
      if (step === 'replan') { replan = true; break; }
    }
    if (!replan) break;
  }

  await cleanUp();
  const remaining = planMirror({ notes: live, folders, manifest, contents, blocked }).actions
    .filter(action => action.kind !== 'export' || context.failed.get(action.noteId) !== action.content).length;
  record.status = {
    lastSyncAt: env.now(),
    error: null,
    failedNotes: [...context.failed.keys()].flatMap(id => byId.get(id) ? [byId.get(id)!.title] : []),
    keptEdited: [...keptEdited].sort(),
    remaining,
  };
  await save();
  return record.status;

  async function cleanUp(): Promise<void> {
    // A write the app never finished, for a note that now has another path.
    for (const [noteId, path] of Object.entries(manifest.pending)) {
      const entry = manifest.entries[noteId];
      if (entry && pathKey(entry.path) === pathKey(path)) { clearPending(noteId); continue; }
      const current = await destination.stat(path);
      if (current && ownerOf(path) === undefined && ownsPending(noteId, path, current)) {
        await destination.remove(path, manifest.partial[noteId] ?? current);
      }
      clearPending(noteId);
    }
    const used = new Set(Object.values(manifest.entries).flatMap(entry => parentDirectories(pathKey(entry.path))));
    const deepestFirst = [...manifest.directories].sort((a, b) => b.split('/').length - a.split('/').length);
    for (const directory of deepestFirst) {
      if (used.has(pathKey(directory))) continue;
      if (await destination.removeEmptyDirectory(directory)) {
        manifest.directories = manifest.directories.filter(item => item !== directory);
      }
    }
  }
}

/** Records a destination-level failure without touching its manifest. */
export async function recordDestinationError(env: MirrorEnv, key: string, code: DestinationErrorCode): Promise<MirrorStatus> {
  const record = parseRecord(await env.loadRecord(key));
  record.status = { ...record.status, error: code };
  await env.saveRecord(key, JSON.stringify(record));
  return record.status;
}

/** Deletes every temporary PDF a run rendered. */
export async function discardRendered(env: MirrorEnv, context: RunContext): Promise<void> {
  for (const uri of context.rendered.values()) await env.discard(uri).catch(() => undefined);
  context.rendered.clear();
}
