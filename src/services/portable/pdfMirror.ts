// "Auto-save PDFs": keeps a PDF of every note in a folder the user picked
// and, on iOS, in OpenNotes' iCloud Drive folder. One engine, two destinations.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { DRIVE_PDF_FOLDER } from '../iCloudNotebookFormat';
import { noteId as randomId } from '../../utils/id';
import { sanitizeComponent } from './fileNames';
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
const MARKER = '.opennotes-pdfs.json';
const DEBOUNCE_MS = 6000;

export const mirrorSupported = !!PortableFiles;
export const driveMirrorSupported = Platform.OS === 'ios' && mirrorSupported;

let settings: MirrorSettings | null = null;
const states: Record<MirrorSlot, SlotState> = { folder: { status: null, syncing: false }, icloud: { status: null, syncing: false } };
const listeners = new Set<() => void>();
let started = false;

function notify(): void {
  for (const listener of listeners) listener();
}

export function observeMirror(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function mirrorState(slot: MirrorSlot): SlotState {
  return states[slot];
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
  return settings;
}

async function saveSettings(next: MirrorSettings): Promise<void> {
  settings = next;
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  notify();
}

function folderKey(id: string): string {
  return `folder-${id}`;
}

function driveKey(account: string, folderName: string): string {
  return `icloud-${account}-${folderName}`;
}

/**
 * Picks this device's PDF folder in iCloud Drive: "PDFs", or "PDFs (<device>)"
 * when another device already keeps "PDFs". Two devices never write the same
 * files, so neither ever overwrites or deletes the other's PDFs.
 */
async function claimDriveFolder(current: MirrorSettings, device: string): Promise<string> {
  const native = requirePortableFiles();
  const label = sanitizeComponent(device, 'Device').replace(/[()]/g, ' ').trim().slice(0, 60) || 'Device';
  const candidates = [current.icloud.folderName, DRIVE_PDF_FOLDER, `${DRIVE_PDF_FOLDER} (${label})`,
    ...Array.from({ length: 20 }, (_, i) => `${DRIVE_PDF_FOLDER} (${label} ${i + 2})`)];
  for (const name of candidates) {
    if (!name) continue;
    const raw = await native.readText('icloud', name, MARKER);
    if (raw !== null) {
      let owner: unknown = null;
      try { owner = (JSON.parse(raw) as { device?: unknown }).device; } catch { owner = null; }
      if (owner === current.deviceId) return name;
      continue;
    }
    // Unclaimed (or our own folder whose marker was removed). Claiming a folder
    // that already holds files is safe: the engine never touches files it did not write.
    await native.writeText('icloud', name, MARKER, JSON.stringify({
      device: current.deviceId,
      note: 'Written by OpenNotes. Keep this file so this device recognizes its PDFs.',
    }));
    return name;
  }
  throw new DestinationError('unavailable', 'No PDF folder is available in iCloud Drive');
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
  if (driveMirrorSupported && current.icloud.enabled) {
    list.push({
      slot: 'icloud',
      errorKey: async () => current.icloud.account && current.icloud.folderName
        ? driveKey(current.icloud.account, current.icloud.folderName) : null,
      open: async () => {
        const info = await requirePortableFiles().driveInfo().catch(error => { throw destinationFailure(error); });
        if (info.state !== 'ready') throw new DestinationError('unavailable');
        const name = await claimDriveFolder(current, info.device).catch(error => {
          throw error instanceof DestinationError ? error : destinationFailure(error);
        });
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
