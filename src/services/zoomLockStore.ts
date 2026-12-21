import AsyncStorage from '@react-native-async-storage/async-storage';
import { createPromiseQueue } from '../utils/promiseQueue';
import { ZOOM_LOCK_KEY, parseZoomLocks, withZoomLock } from '../utils/zoomLock';

const writes = createPromiseQueue();

export async function readZoomLock(noteId: string): Promise<number | null> {
  return parseZoomLocks(await AsyncStorage.getItem(ZOOM_LOCK_KEY))[noteId] ?? null;
}

/** Read-modify-write through one queue so two panes locking at once never drop a lock. */
export function saveZoomLock(noteId: string, ratio: number | null): Promise<void> {
  return writes.enqueue(async () => {
    const locks = parseZoomLocks(await AsyncStorage.getItem(ZOOM_LOCK_KEY));
    if (ratio === null && !(noteId in locks)) return;
    await AsyncStorage.setItem(ZOOM_LOCK_KEY, JSON.stringify(withZoomLock(locks, noteId, ratio)));
  });
}

/** Called when a note is permanently deleted. */
export function forgetZoomLock(noteId: string): Promise<void> {
  return saveZoomLock(noteId, null);
}
