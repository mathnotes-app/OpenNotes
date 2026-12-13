import * as FileSystem from 'expo-file-system/legacy';
import { recordingFileName } from '../utils/voiceNotes';

/** Voice notes live beside images: recordings/<noteId>/<recordingId>.m4a. */
export const RECORDINGS_SUBDIR = 'recordings/';

export function noteRecordingsDir(noteId: string): string {
  if (!FileSystem.documentDirectory) throw new Error('Recording storage unavailable');
  return `${FileSystem.documentDirectory}${RECORDINGS_SUBDIR}${encodeURIComponent(noteId)}/`;
}

export function recordingUri(noteId: string, recordingId: string): string {
  return `${noteRecordingsDir(noteId)}${recordingFileName(recordingId)}`;
}

/** Moves a finished recording from the recorder's cache into the note's folder. */
export async function saveRecordingFile(noteId: string, recordingId: string, sourceUri: string): Promise<string> {
  const dir = noteRecordingsDir(noteId);
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const dest = recordingUri(noteId, recordingId);
  await FileSystem.moveAsync({ from: sourceUri, to: dest });
  return dest;
}

export async function deleteRecordingFile(noteId: string, recordingId: string): Promise<void> {
  await FileSystem.deleteAsync(recordingUri(noteId, recordingId), { idempotent: true });
}

export async function deleteRecordingsForNote(noteId: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(noteRecordingsDir(noteId), { idempotent: true });
  } catch (error) {
    if (__DEV__) console.log('[audioStorage] delete failed', noteId, error);
  }
}

export async function recordingExists(noteId: string, recordingId: string): Promise<boolean> {
  try {
    return (await FileSystem.getInfoAsync(recordingUri(noteId, recordingId))).exists;
  } catch {
    return false;
  }
}
