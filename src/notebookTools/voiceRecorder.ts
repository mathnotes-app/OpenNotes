import { useSyncExternalStore } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { Audio } from 'expo-av';
import * as FS from 'expo-file-system/legacy';
import { voiceDirectory } from './voiceStorage';
import { t } from '../i18n';

// One microphone, one recording. The toolbar button, the notebook panel and
// Apple Pencil actions all drive this single recorder, so a recording started
// in one place shows and stops everywhere.

export type RecorderState =
  | { status: 'idle' }
  | { status: 'starting' | 'recording' | 'stopping'; scope: string; elapsedMs: number };

const IDLE: RecorderState = { status: 'idle' };
let state: RecorderState = IDLE;
let recording: Audio.Recording | null = null;
let heardRecording = false;
let operations: Promise<unknown> = Promise.resolve();
let appStateSubscription: { remove: () => void } | null = null;
const listeners = new Set<() => void>();
const savedListeners = new Set<(scope: string) => void>();
const playbackStoppers = new Set<() => Promise<void>>();

function setState(next: RecorderState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Run recorder operations one at a time so rapid taps cannot overlap. */
function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const next = operations.then(operation, operation);
  operations = next.catch(() => undefined);
  return next;
}

export function useVoiceRecorder(): RecorderState {
  return useSyncExternalStore(subscribe, () => state);
}

export function isRecordingScope(current: RecorderState, scope: string): boolean {
  return current.status !== 'idle' && current.scope === scope;
}

/** Elapsed time of the recording in `scope`, or 0 when it is not recording. */
export function recordingElapsedMs(current: RecorderState, scope: string): number {
  return current.status !== 'idle' && current.scope === scope ? current.elapsedMs : 0;
}

/** Called with the notebook scope after a recording is saved to it. */
export function onVoiceNoteSaved(listener: (scope: string) => void) {
  savedListeners.add(listener);
  return () => {
    savedListeners.delete(listener);
  };
}

/** Playback must stop before the microphone takes over the audio session. */
export function registerPlaybackStopper(stop: () => Promise<void>) {
  playbackStoppers.add(stop);
  return () => {
    playbackStoppers.delete(stop);
  };
}

export function reportVoiceFailure() {
  Alert.alert(t.voiceRecorder.failedTitle, t.voiceRecorder.failedBody);
}

function showPermissionAlert() {
  Alert.alert(t.voiceRecorder.permissionTitle, t.voiceRecorder.permissionBody, [
    { text: t.common.cancel, style: 'cancel' },
    { text: t.voiceRecorder.openSettings, onPress: () => void Linking.openSettings().catch(reportVoiceFailure) },
  ]);
}

function watchAppState() {
  if (appStateSubscription) return;
  appStateSubscription = AppState.addEventListener('change', (next) => {
    // iOS suspends the microphone in the background; save what was recorded.
    if (next === 'background') void stopVoiceRecording().catch(reportVoiceFailure);
  });
}

function handleStatus(status: Audio.RecordingStatus) {
  if (!recording || state.status !== 'recording') return;
  if (status.isRecording) {
    heardRecording = true;
    setState({ ...state, elapsedMs: status.durationMillis });
    return;
  }
  // The audio session was taken away (a call, Siri, another app, or a media
  // services reset): keep everything recorded so far and tell the user.
  const interrupted = heardRecording && !status.isDoneRecording;
  if (interrupted || status.mediaServicesDidReset) {
    void stopVoiceRecording()
      .then((saved) => {
        if (saved) Alert.alert(t.voiceRecorder.interruptedTitle, t.voiceRecorder.interruptedBody);
      })
      .catch(reportVoiceFailure);
  }
}

async function finishRecording(active: Audio.Recording, scope: string): Promise<boolean> {
  try {
    try {
      await active.stopAndUnloadAsync();
    } catch (error) {
      // A recording that captured nothing cannot be stopped; there is nothing to save.
      if (!heardRecording) return false;
      throw error;
    }
    const uri = active.getURI();
    if (!uri) throw new Error('Recording unavailable');
    const dir = voiceDirectory(scope);
    await FS.makeDirectoryAsync(dir, { intermediates: true });
    await FS.moveAsync({ from: uri, to: dir + Date.now() + '.m4a' });
    savedListeners.forEach((listener) => listener(scope));
    return true;
  } finally {
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
  }
}

/** Stops and saves the current recording. Resolves true when a clip was saved. */
export function stopVoiceRecording(): Promise<boolean> {
  return serialize(async () => {
    const active = recording;
    if (!active || state.status === 'idle') return false;
    const scope = state.scope;
    recording = null;
    setState({ status: 'stopping', scope, elapsedMs: state.elapsedMs });
    try {
      return await finishRecording(active, scope);
    } finally {
      heardRecording = false;
      setState(IDLE);
    }
  });
}

export type StartResult = 'started' | 'denied' | 'background';

/** Starts recording into the notebook `scope`, saving any other recording first. */
export function startVoiceRecording(scope: string): Promise<StartResult> {
  return serialize(async () => {
    if (recording && state.status !== 'idle') {
      if (state.scope === scope) return 'started';
      const previous = recording;
      const previousScope = state.scope;
      recording = null;
      await finishRecording(previous, previousScope).finally(() => setState(IDLE));
    }
    const permission = await Audio.requestPermissionsAsync();
    if (!permission.granted) {
      showPermissionAlert();
      return 'denied';
    }
    if (AppState.currentState === 'background') return 'background';
    await Promise.all([...playbackStoppers].map((stop) => stop()));
    setState({ status: 'starting', scope, elapsedMs: 0 });
    try {
      await FS.makeDirectoryAsync(voiceDirectory(scope), { intermediates: true });
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      heardRecording = false;
      const created = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY, handleStatus, 500);
      recording = created.recording;
      watchAppState();
      setState({ status: 'recording', scope, elapsedMs: 0 });
      return 'started';
    } catch (error) {
      recording = null;
      setState(IDLE);
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => undefined);
      throw error;
    }
  });
}

/** Toolbar and Pencil entry point: start in `scope`, or stop if it is recording there. */
export async function toggleVoiceRecording(scope: string): Promise<void> {
  if (isRecordingScope(state, scope)) {
    await stopVoiceRecording();
    return;
  }
  await startVoiceRecording(scope);
}

/** Saves the recording when the notebook it belongs to closes. */
export async function stopVoiceRecordingFor(scope: string): Promise<void> {
  if (isRecordingScope(state, scope)) await stopVoiceRecording();
}

export function formatRecordingClock(ms: number): string {
  return Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
}
