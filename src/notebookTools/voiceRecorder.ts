import { useSyncExternalStore } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { Audio } from 'expo-av';
import * as FS from 'expo-file-system/legacy';
import { voiceDirectory } from './voiceStorage';
import { t } from '../i18n';
import { createPromiseQueue } from '../utils/promiseQueue';

// One microphone, one recording. The toolbar button, the notebook panel and
// Apple Pencil actions all drive this single recorder, so a recording started
// in one place shows and stops everywhere. Every public operation runs on one
// queue and makes its start/stop decision there, so callers need no guards
// against rapid repeated taps.

type RecorderState =
  | { status: 'idle' }
  | { status: 'starting' | 'recording' | 'stopping'; scope: string; elapsedMs: number };
export type RecorderStatus = RecorderState['status'];

const IDLE: RecorderState = { status: 'idle' };
let state: RecorderState = IDLE;
let recording: Audio.Recording | null = null;
let heardRecording = false;
const operations = createPromiseQueue();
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

function statusFor(scope: string): RecorderStatus {
  return state.status !== 'idle' && state.scope === scope ? state.status : 'idle';
}

/** Recorder status for one notebook; 'idle' while another notebook records. */
export function useRecorderStatus(scope: string): RecorderStatus {
  return useSyncExternalStore(subscribe, () => statusFor(scope));
}

/** Whole seconds recorded in `scope`, so subscribers re-render at most once a second. */
export function useRecordingSeconds(scope: string): number {
  return useSyncExternalStore(subscribe, () =>
    state.status !== 'idle' && state.scope === scope ? Math.floor(state.elapsedMs / 1000) : 0);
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
    // The notebook folder may have been removed while recording.
    await FS.makeDirectoryAsync(dir, { intermediates: true });
    await FS.moveAsync({ from: uri, to: dir + Date.now() + '.m4a' });
    savedListeners.forEach((listener) => listener(scope));
    return true;
  } finally {
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
  }
}

async function stopNow(): Promise<boolean> {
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
}

async function startNow(scope: string): Promise<void> {
  await stopNow();
  const permission = await Audio.requestPermissionsAsync();
  if (!permission.granted) {
    showPermissionAlert();
    return;
  }
  if (AppState.currentState === 'background') return;
  await Promise.all([...playbackStoppers].map((stop) => stop()));
  setState({ status: 'starting', scope, elapsedMs: 0 });
  try {
    await Promise.all([
      FS.makeDirectoryAsync(voiceDirectory(scope), { intermediates: true }),
      Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true }),
    ]);
    heardRecording = false;
    const created = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY, handleStatus, 500);
    recording = created.recording;
    watchAppState();
    setState({ status: 'recording', scope, elapsedMs: 0 });
  } catch (error) {
    recording = null;
    setState(IDLE);
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => undefined);
    throw error;
  }
}

/** Stops and saves the current recording. Resolves true when a clip was saved. */
export function stopVoiceRecording(): Promise<boolean> {
  return operations.enqueue(stopNow);
}

/**
 * Toolbar, panel and Pencil entry point: stop if `scope` is recording,
 * otherwise start recording there (saving any other notebook's recording).
 * The decision is made when the operation runs, after earlier ones finish.
 */
export function toggleVoiceRecording(scope: string): Promise<void> {
  return operations.enqueue(async () => {
    if (statusFor(scope) !== 'idle') await stopNow();
    else await startNow(scope);
  });
}

/** Saves the recording when the notebook it belongs to closes. */
export function stopVoiceRecordingFor(scope: string): Promise<void> {
  return operations.enqueue(async () => {
    if (statusFor(scope) !== 'idle') await stopNow();
  });
}

export function formatRecordingClock(ms: number): string {
  return Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
}
