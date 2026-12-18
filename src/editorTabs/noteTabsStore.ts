import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { listAllMetadata } from '../services/notesRepo';
import {
  EMPTY_TABS,
  closeTab,
  openTab,
  parseTabs,
  pruneTabs,
  serializeTabs,
  type NoteTabsState,
} from './tabsModel';

const STORAGE_KEY = '@opennotes:editorTabs';

export interface NoteTabsSnapshot extends NoteTabsState {
  /** Titles from the catalog, keyed by note id. */
  titles: ReadonlyMap<string, string>;
}

type Operation = (state: NoteTabsState) => NoteTabsState;

let snapshot: NoteTabsSnapshot = { ...EMPTY_TABS, titles: new Map() };
let hydration: Promise<void> | null = null;
let hydrated = false;
// Changes made before the stored tabs are read are replayed on top of them.
let pending: Operation[] = [];
let writes: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function emit(state: NoteTabsState, titles = snapshot.titles) {
  snapshot = { tabs: state.tabs, titles };
  listeners.forEach(listener => listener());
}

function persist(state: NoteTabsState) {
  const value = serializeTabs(state);
  writes = writes
    .then(() => AsyncStorage.setItem(STORAGE_KEY, value))
    .catch(error => { if (__DEV__) console.warn('[noteTabs] save failed', error); });
}

function apply(operation: Operation) {
  if (!hydrated) {
    pending.push(operation);
    emit(operation(snapshot));
    void hydrateTabs();
    return;
  }
  const next = operation(snapshot);
  if (next.tabs === snapshot.tabs) return;
  emit(next);
  persist(next);
}

export function hydrateTabs(): Promise<void> {
  if (hydration) return hydration;
  hydration = AsyncStorage.getItem(STORAGE_KEY)
    .then(raw => parseTabs(raw))
    .catch(error => {
      if (__DEV__) console.warn('[noteTabs] load failed', error);
      return EMPTY_TABS;
    })
    .then(stored => {
      const replay = pending;
      pending = [];
      hydrated = true;
      const next = replay.reduce<NoteTabsState>((state, operation) => operation(state), stored);
      emit(next);
      if (replay.length) persist(next);
    });
  return hydration;
}

export function openNoteTab(id: string, activeId: string | null) {
  const now = Date.now();
  apply(state => openTab(state, id, now, activeId));
}

export function closeNoteTab(id: string) {
  apply(state => closeTab(state, id));
}

/**
 * Reads the catalog, refreshes tab titles and drops notes that were deleted
 * or moved to Trash. A failed read keeps every tab: an unreadable catalog is
 * not evidence that a note is gone.
 */
export async function refreshNoteTabs(keep: string | null): Promise<void> {
  const [, notes] = await Promise.all([
    hydrateTabs(),
    listAllMetadata().catch(error => {
      if (__DEV__) console.warn('[noteTabs] catalog read failed', error);
      return null;
    }),
  ]);
  if (!notes) return;
  const titles = new Map(notes.map(note => [note.id, note.title]));
  const next = pruneTabs(snapshot, new Set(titles.keys()), keep);
  const pruned = next.tabs !== snapshot.tabs;
  if (!pruned && !titlesChanged(snapshot, next.tabs, titles)) return;
  emit(next, titles);
  if (pruned) persist(next);
}

/** Only the titles of open tabs are displayed, so only those trigger an update. */
function titlesChanged(current: NoteTabsSnapshot, tabs: NoteTabsState['tabs'], titles: ReadonlyMap<string, string>): boolean {
  return tabs.some(tab => current.titles.get(tab.id) !== titles.get(tab.id));
}

export function getNoteTabsSnapshot(): NoteTabsSnapshot {
  return snapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useNoteTabs(): NoteTabsSnapshot {
  return useSyncExternalStore(subscribe, () => snapshot);
}
