import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { t } from '../i18n';

// Which notebooks currently show their PDF pages without annotations. This is
// a per-device view setting: it never changes notebook data, so ink, text
// boxes and images are untouched and export is unaffected.
const KEY = '@notebook-annotations-hidden-v1';

let hiddenIds: ReadonlySet<string> = new Set();
let read: Promise<void> | undefined;
/** Toggles made before the stored set finished loading, applied on top of it. */
const changesBeforeRead = new Map<string, boolean>();
let loaded = false;
let writes = Promise.resolve();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function apply(next: ReadonlySet<string>) {
  hiddenIds = next;
  listeners.forEach((listener) => listener());
}

function persist() {
  const value = JSON.stringify([...hiddenIds]);
  writes = writes
    .then(() => AsyncStorage.setItem(KEY, value))
    .catch(() => Alert.alert(t.annotations.title, t.common.pleaseTryAgain));
}

function ensureLoaded(): Promise<void> {
  read ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      const stored = new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
      for (const [id, hidden] of changesBeforeRead) {
        if (hidden) stored.add(id);
        else stored.delete(id);
      }
      changesBeforeRead.clear();
      loaded = true;
      apply(stored);
    })
    .catch((error: unknown) => {
      // Unreadable storage: start from "everything visible" plus any toggles
      // already made, and keep working so the switch still responds.
      if (__DEV__) console.warn('[annotationVisibility] read failed', error);
      loaded = true;
      changesBeforeRead.clear();
    });
  return read;
}

export function setAnnotationsHidden(noteId: string, hidden: boolean): void {
  if (!loaded) {
    // The in-memory set is not authoritative yet: record the intent so it
    // wins over whatever the stored set says once it arrives.
    changesBeforeRead.set(noteId, hidden);
    void ensureLoaded().then(persist);
  } else if (hiddenIds.has(noteId) === hidden) {
    return;
  }
  const next = new Set(hiddenIds);
  if (hidden) next.add(noteId);
  else next.delete(noteId);
  apply(next);
  if (loaded) persist();
}

/** Drops a deleted notebook's entry so the stored set does not grow forever. */
export async function forgetAnnotationVisibility(noteId: string): Promise<void> {
  await ensureLoaded();
  if (!hiddenIds.has(noteId)) return;
  const next = new Set(hiddenIds);
  next.delete(noteId);
  apply(next);
  persist();
  await writes;
}

/** Whether annotations are hidden for this notebook. Only PDF notebooks can hide them. */
export function useAnnotationsHidden(noteId: string, isPdf: boolean): boolean {
  useEffect(() => { void ensureLoaded(); }, []);
  const hidden = useSyncExternalStore(subscribe, () => hiddenIds.has(noteId));
  return isPdf && hidden;
}
