import * as FS from 'expo-file-system/legacy';
export function voiceDirectory(scope: string) {
  if (!scope || !FS.documentDirectory) throw new Error('Recording storage unavailable');
  return FS.documentDirectory + 'voice-notes/v1-' + encodeURIComponent(scope) + '/';
}
export async function removeVoiceNotes(scope: string) {
  await FS.deleteAsync(voiceDirectory(scope), { idempotent: true });
}
