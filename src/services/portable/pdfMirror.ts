// "Auto-save PDFs": keeps a PDF of every note in a folder the user picked
// and, on iOS, in OpenNotes' iCloud Drive folder. One engine, two destinations.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { isDriveEnabled } from '../iCloudDrive';
import { DRIVE_PDF_FOLDER } from '../iCloudNotebookFormat';
import { noteId as randomId } from '../../utils/id';
import { claimDriveFolder } from './driveFolder';
import { DestinationError, parseRecord, type MirrorStatus } from './mirrorEngine';
import { mirrorEnv, nativeDestination, destinationFailure } from './mirrorEnv';
import { createMirrorRunner, type DestinationSource } from './mirrorScheduler';
import { onMirrorSignal } from './mirrorSignals';
import { PortableFiles, requirePortableFiles, type FolderInfo } from './portableFilesModule';

export type MirrorSlot = 'folder' | 'icloud';

export interface MirrorSettings {
  folder: { enabled: boolean; id: string; name: string } | null;
  icloud: { enabled: boolean; account: string | null; folderName: string | null };
  deviceId: string;
}

export interface SlotState {
  status: MirrorStatus | null;
  syncing: boolean;
}

const SETTINGS_KEY = '@opennotes:pdf-mirror:v1';
const DEBOUNCE_MS = 6000;

export const mirrorSupported = !!PortableFiles;
export const driveMirrorSupported = Platform.OS === 'ios' && mirrorSupported;

let settings: MirrorSettings | null = null;
const states: Record<MirrorSlot, SlotState> = { folder: { status: null, syncing: false }, icloud: { status: null, syncing: false } };
const listeners = new Set<() => void>();
let started = false;

export interface MirrorSnapshot {
  /** null until loaded. */
  settings: MirrorSettings | null;
  folder: SlotState;
  icloud: SlotState;
}

let snapshot: MirrorSnapshot = { settings: null, folder: states.folder, icloud: states.icloud };

function notify(): void {
  snapshot = { settings, folder: { ...states.folder }, icloud: { ...states.icloud } };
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

export async function loadMirrorSettings(): Promise<MirrorSettings> {
  if (settings) return settings;
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  let parsed: Partial<MirrorSettings> | null = null;
  try { parsed = raw ? JSON.parse(raw) as Partial<MirrorSettings> : null; } catch { parsed = null; }
  const folder = parsed?.folder;
  const icloud = parsed?.icloud;
  settings = {
    folder: folder && typeof folder.id === 'string' && typeof folder.name === 'string'
      ? { enabled: folder.enabled === true, id: folder.id, name: folder.name } : null,
    icloud: {
      enabled: icloud?.enabled === true,
      account: typeof icloud?.account === 'string' ? icloud.account : null,
      folderName: typeof icloud?.folderName === 'string' ? icloud.folderName : null,
    },
    deviceId: typeof parsed?.deviceId === 'string' ? parsed.deviceId : randomId(),
  };
  if (!parsed?.deviceId) await saveSettings(settings);
  else notify();
  return settings;
}

/**
 * Applies new settings at once, so switches flip on tap even while a mirror
 * run keeps storage busy, then persists them. A failed write restores the
 * previous settings (unless a newer change replaced them) and rethrows.
 */
async function saveSettings(next: MirrorSettings): Promise<void> {
  const previous = settings;
  settings = next;
  notify();
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch (error) {
    if (settings === next) {
      settings = previous;
      notify();
    }
    throw error;
  }
}

function folderKey(id: string): string {
  return `folder-${id}`;
}

function driveKey(account: string, folderName: string): string {
  return `icloud-${account}-${folderName}`;
}

async function sources(): Promise<DestinationSource[]> {
  const current = await loadMirrorSettings();
  const list: DestinationSource[] = [];
  const folder = current.folder;
  if (folder?.enabled) {
    list.push({
      slot: 'folder',
      errorKey: async () => folderKey(folder.id),
      open: async () => {
        const info = await requirePortableFiles().folderInfo().catch(error => { throw destinationFailure(error); });
        if (info.state !== 'ready') throw new DestinationError(info.state === 'permission' ? 'permission' : 'missing');
        if (info.id !== folder.id) throw new DestinationError('missing', 'A different folder is selected');
        return nativeDestination(folderKey(folder.id), 'folder', '');
      },
    });
  }
  // The iCloud PDF folder is part of iCloud Drive sync: it pauses while sync is off.
  if (driveMirrorSupported && current.icloud.enabled && await isDriveEnabled()) {
    list.push({
      slot: 'icloud',
      errorKey: async () => current.icloud.account && current.icloud.folderName
        ? driveKey(current.icloud.account, current.icloud.folderName) : null,
      open: async () => {
        const info = await requirePortableFiles().driveInfo().catch(error => { throw destinationFailure(error); });
        if (info.state !== 'ready') throw new DestinationError('unavailable');
        const native = requirePortableFiles();
        const files = {
          readText: (folder: string, path: string) => native.readText('icloud', folder, path),
          writeText: async (folder: string, path: string, text: string) => { await native.writeText('icloud', folder, path, text); },
        };
        const name = await claimDriveFolder(files, DRIVE_PDF_FOLDER, current.icloud.folderName, current.deviceId, info.device)
          .catch(error => { throw destinationFailure(error); });
        if (!name) throw new DestinationError('unavailable', 'No PDF folder is available in iCloud Drive');
        if (name !== current.icloud.folderName || info.id !== current.icloud.account) {
          await saveSettings({ ...current, icloud: { ...current.icloud, account: info.id, folderName: name } });
        }
        return nativeDestination(driveKey(info.id, name), 'icloud', name);
      },
    });
  }
  return list;
}

const runner = createMirrorRunner({
  env: mirrorEnv,
  destinations: sources,
  debounceMs: DEBOUNCE_MS,
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
  onStatus: (slot, status) => {
    const state = states[slot as MirrorSlot];
    if (!state) return;
    if (status === 'syncing') state.syncing = true;
    else { state.syncing = false; state.status = status; }
    notify();
  },
});

/** Loads the last saved status of each enabled destination for Settings. */
async function loadStatuses(): Promise<void> {
  const current = await loadMirrorSettings();
  if (current.folder) states.folder.status = parseRecord(await mirrorEnv.loadRecord(folderKey(current.folder.id))).status;
  if (current.icloud.account && current.icloud.folderName) {
    states.icloud.status = parseRecord(await mirrorEnv.loadRecord(driveKey(current.icloud.account, current.icloud.folderName))).status;
  }
  notify();
}

/** Starts listening for library changes and resumes any unfinished work. Call once. */
export function startPdfMirror(): void {
  if (started || !mirrorSupported) return;
  started = true;
  onMirrorSignal(signal => {
    if (!settings?.folder?.enabled && !settings?.icloud.enabled) return;
    if (signal.kind === 'noteSaved') runner.noteSaved(signal.noteId);
    else runner.schedule();
  });
  AppState.addEventListener('change', state => {
    if (state === 'active' && (settings?.folder?.enabled || settings?.icloud.enabled)) runner.schedule();
  });
  void loadStatuses().then(() => {
    if (settings?.folder?.enabled || settings?.icloud.enabled) runner.schedule();
  }).catch(error => { if (__DEV__) console.warn('[pdfMirror] could not resume', error); });
}

/** Shows the system folder picker; on success enables the folder mirror. */
export async function chooseMirrorFolder(): Promise<FolderInfo | null> {
  const picked = await requirePortableFiles().pickFolder();
  if (!picked) return null;
  if (picked.state !== 'ready') return picked;
  const current = await loadMirrorSettings();
  runner.cancel();
  await saveSettings({ ...current, folder: { enabled: true, id: picked.id, name: picked.name } });
  states.folder = { status: parseRecord(await mirrorEnv.loadRecord(folderKey(picked.id))).status, syncing: false };
  notify();
  void runner.runNow();
  return picked;
}

/** Turning off keeps every PDF already saved and the list of what OpenNotes wrote. */
export async function setFolderMirrorEnabled(enabled: boolean): Promise<void> {
  const current = await loadMirrorSettings();
  if (!current.folder) return;
  if (!enabled) runner.cancel();
  await saveSettings({ ...current, folder: { ...current.folder, enabled } });
  if (enabled) void runner.runNow();
}

export async function setDriveMirrorEnabled(enabled: boolean): Promise<void> {
  const current = await loadMirrorSettings();
  if (!enabled) runner.cancel();
  await saveSettings({ ...current, icloud: { ...current.icloud, enabled } });
  if (enabled) void runner.runNow();
}

/** Runs now and retries notes that failed before. */
export function syncMirrorNow(): Promise<void> {
  return runner.runNow();
}
