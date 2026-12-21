// "Auto-save PDFs": keeps a PDF of every note in a folder the user picked.
// The folder can be anywhere the system picker reaches, iCloud Drive included.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { DestinationError, parseRecord, type MirrorStatus } from './mirrorEngine';
import { discardLegacyDriveRecords, mirrorEnv, nativeDestination, destinationFailure } from './mirrorEnv';
import { normalizeMirrorSettings, type MirrorSettings } from './mirrorSettings';
import { createMirrorRunner, type DestinationSource } from './mirrorScheduler';
import { onMirrorSignal } from './mirrorSignals';
import { createSettingsStore } from './mirrorSettingsStore';
import { PortableFiles, requirePortableFiles, type FolderInfo } from './portableFilesModule';

export interface SlotState {
  status: MirrorStatus | null;
  syncing: boolean;
}

const SETTINGS_KEY = '@opennotes:pdf-mirror:v1';
const DEBOUNCE_MS = 6000;
const FOLDER_SLOT = 'folder';

export const mirrorSupported = !!PortableFiles;

const store = createSettingsStore<MirrorSettings>({
  write: value => AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(value)),
  notify: () => notify(),
});
let folderState: SlotState = { status: null, syncing: false };
const listeners = new Set<() => void>();
let started = false;

export interface MirrorSnapshot {
  /** null until loaded. */
  settings: MirrorSettings | null;
  folder: SlotState;
}

let snapshot: MirrorSnapshot = { settings: null, folder: folderState };

function notify(): void {
  snapshot = { settings: store.get(), folder: { ...folderState } };
  for (const listener of listeners) listener();
}

export function observeMirror(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Immutable view for React; replaced on every change. */
export function mirrorSnapshot(): MirrorSnapshot {
  return snapshot;
}

let loading: Promise<MirrorSettings> | null = null;

/** Loads the stored settings once; concurrent callers share the same read. */
export function loadMirrorSettings(): Promise<MirrorSettings> {
  const loaded = store.get();
  if (loaded) return Promise.resolve(loaded);
  loading ??= readSettings().finally(() => { loading = null; });
  return loading;
}

async function readSettings(): Promise<MirrorSettings> {
  const { settings: loaded, legacyDrive } = normalizeMirrorSettings(await AsyncStorage.getItem(SETTINGS_KEY));
  store.hydrate(loaded);
  if (!legacyDrive) {
    notify();
    return loaded;
  }
  // Internal 1.4 builds could also write PDFs to iCloud Drive. That option was
  // merged into the folder setting (a folder in iCloud Drive does the same), so
  // the stored switch is dropped and nothing writes there again. PDFs already
  // in iCloud Drive stay exactly where they are.
  await store.update(latest => latest);
  // Only local bookkeeping files; nothing reads them again, so settings need not wait.
  void discardLegacyDriveRecords().catch(error =>
    console.warn('[pdfMirror] could not remove old iCloud PDF records', error));
  return loaded;
}

function folderKey(id: string): string {
  return `folder-${id}`;
}

async function sources(): Promise<DestinationSource[]> {
  const folder = (await loadMirrorSettings()).folder;
  if (!folder?.enabled) return [];
  return [{
    slot: FOLDER_SLOT,
    errorKey: async () => folderKey(folder.id),
    open: async () => {
      const info = await requirePortableFiles().folderInfo().catch(error => { throw destinationFailure(error); });
      if (info.state !== 'ready') throw new DestinationError(info.state === 'permission' ? 'permission' : 'missing');
      if (info.id !== folder.id) throw new DestinationError('missing', 'A different folder is selected');
      return nativeDestination(folderKey(folder.id));
    },
  }];
}

const runner = createMirrorRunner({
  env: mirrorEnv,
  destinations: sources,
  debounceMs: DEBOUNCE_MS,
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
  onStatus: (slot, status) => {
    if (slot !== FOLDER_SLOT) return;
    folderState = status === 'syncing' ? { ...folderState, syncing: true } : { status, syncing: false };
    notify();
  },
});

/** Loads the last saved status of the folder for Settings. */
async function loadStatus(): Promise<void> {
  const current = await loadMirrorSettings();
  if (current.folder) {
    folderState = { ...folderState, status: parseRecord(await mirrorEnv.loadRecord(folderKey(current.folder.id))).status };
  }
  notify();
}

const isEnabled = () => !!store.get()?.folder?.enabled;

/** Starts listening for library changes and resumes any unfinished work. Call once. */
export function startPdfMirror(): void {
  if (started || !mirrorSupported) return;
  started = true;
  onMirrorSignal(signal => {
    if (!isEnabled()) return;
    if (signal.kind === 'noteSaved') runner.noteSaved(signal.noteId);
    else runner.schedule();
  });
  AppState.addEventListener('change', state => {
    if (state === 'active' && isEnabled()) runner.schedule();
  });
  void loadStatus().then(() => {
    if (isEnabled()) runner.schedule();
  }).catch(error => { if (__DEV__) console.warn('[pdfMirror] could not resume', error); });
}

/** Shows the system folder picker; on success enables the folder mirror. */
export async function chooseMirrorFolder(): Promise<FolderInfo | null> {
  const picked = await requirePortableFiles().pickFolder();
  if (!picked) return null;
  if (picked.state !== 'ready') return picked;
  await loadMirrorSettings();
  runner.cancel();
  await store.update(latest => ({ ...latest, folder: { enabled: true, id: picked.id, name: picked.name } }));
  folderState = { status: parseRecord(await mirrorEnv.loadRecord(folderKey(picked.id))).status, syncing: false };
  notify();
  void runner.runNow();
  return picked;
}

/** Turning off keeps every PDF already saved and the list of what OpenNotes wrote. */
export async function setFolderMirrorEnabled(enabled: boolean): Promise<void> {
  const current = await loadMirrorSettings();
  if (!current.folder) return;
  if (!enabled) runner.cancel();
  await store.update(latest => latest.folder ? { ...latest, folder: { ...latest.folder, enabled } } : latest);
  if (enabled) void runner.runNow();
}

/** Runs now and retries notes that failed before. */
export function syncMirrorNow(): Promise<void> {
  return runner.runNow();
}
