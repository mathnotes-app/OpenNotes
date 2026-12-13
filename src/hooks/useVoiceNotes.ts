import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus,
  useAudioRecorder, useAudioRecorderState, type RecordingOptions,
} from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';

import type { NoteMetadata } from '../types/note';
import { t } from '../i18n';
import { recordingUri, saveRecordingFile } from '../services/audioStorage';
import { addRecording, removeRecording } from '../services/notesRepo';
import { recordingId as makeRecordingId } from '../utils/id';
import { inkPlaybackWindow, recordingForStrokeTime, type VoiceRecording } from '../utils/voiceNotes';

/** Speech-quality mono AAC: about 0.5 MB a minute. */
const VOICE_NOTE_OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  bitRate: 64_000,
};
/** Start tap-to-seek playback slightly before the stroke so the sentence is heard. */
const SEEK_LEAD_IN_MS = 1_000;
const MIN_RECORDING_MS = 500;

type RecorderPhase = 'idle' | 'starting' | 'recording' | 'saving';

export interface VoiceNotes {
  phase: RecorderPhase;
  elapsedMs: number;
  recordings: VoiceRecording[];
  /** The recording loaded for playback (bar open), or null. */
  active: VoiceRecording | null;
  playing: boolean;
  positionMs: number;
  /** Engine playback window, or null when not in playback. */
  inkPlayback: { startMs: number; endMs: number; cursorMs: number } | null;
  /** Strokes are timed only while this is true. */
  recordInkTimes: boolean;
  startRecording: () => Promise<void>;
  /** Stops and saves any recording in progress. Safe to call at any time. */
  stopRecording: () => Promise<void>;
  /** Loads a recording into the player from the start; plays it when `autoplay`. */
  open: (recording: VoiceRecording, autoplay: boolean) => void;
  close: () => void;
  togglePlay: () => void;
  seek: (positionMs: number) => void;
  /** Plays from a stroke's time. False when no recording ran when it was written. */
  seekToStrokeTime: (strokeTimeMs: number) => boolean;
  remove: (recording: VoiceRecording) => void;
}

export function useVoiceNotes(
  noteId: string | undefined,
  metadata: NoteMetadata | null,
  onMetadataChange: (next: NoteMetadata) => void,
): VoiceNotes {
  const recordings = useMemo(() => metadata?.recordings ?? [], [metadata?.recordings]);
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const phaseRef = useRef<RecorderPhase>('idle');
  const startedAtRef = useRef(0);
  const [active, setActive] = useState<VoiceRecording | null>(null);
  const loadedIdRef = useRef<string | null>(null);
  const onChangeRef = useRef(onMetadataChange);
  onChangeRef.current = onMetadataChange;

  const setPhaseBoth = (next: RecorderPhase) => { phaseRef.current = next; setPhase(next); };

  const finishRef = useRef<() => Promise<void>>(async () => {});
  const recorder = useAudioRecorder(VOICE_NOTE_OPTIONS, status => {
    // An interruption (call, Siri, another app) ends the recording: keep what was captured.
    if ((status.isFinished || status.hasError) && phaseRef.current === 'recording') void finishRef.current();
  });
  const recorderState = useAudioRecorderState(recorder, 250);
  // Each status tick re-renders the note pane; 5 Hz keeps playback smooth without churning the editor.
  const player = useAudioPlayer(null, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);

  const finishRecording = useCallback(async () => {
    if (phaseRef.current !== 'recording' || !noteId) return;
    setPhaseBoth('saving');
    const startedAtMs = startedAtRef.current;
    const measured = Math.round((recorder.currentTime || 0) * 1000);
    try {
      await recorder.stop();
    } catch (error) {
      if (__DEV__) console.warn('[voiceNotes] stop failed', error);
    }
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    const durationMs = Math.max(measured, 0) || Date.now() - startedAtMs;
    const uri = recorder.uri;
    try {
      if (!uri || durationMs < MIN_RECORDING_MS) return;
      const recording: VoiceRecording = { id: makeRecordingId(), startedAtMs, durationMs };
      await saveRecordingFile(noteId, recording.id, uri);
      const updated = await addRecording(noteId, recording);
      if (updated) onChangeRef.current(updated);
    } catch (error) {
      if (__DEV__) console.warn('[voiceNotes] save failed', error);
      Alert.alert(t.editor.voiceNoteSaveFailed);
    } finally {
      setPhaseBoth('idle');
    }
  }, [noteId, recorder]);
  finishRef.current = finishRecording;

  const startRecording = useCallback(async () => {
    if (phaseRef.current !== 'idle' || !noteId) return;
    setPhaseBoth('starting');
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setPhaseBoth('idle');
        Alert.alert(t.editor.microphoneDeniedTitle, t.editor.microphoneDeniedMessage, [
          { text: t.common.cancel, style: 'cancel' },
          { text: t.editor.openSettings, onPress: () => void Linking.openSettings() },
        ]);
        return;
      }
      player.pause();
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAtRef.current = Date.now();
      setPhaseBoth('recording');
    } catch (error) {
      if (__DEV__) console.warn('[voiceNotes] start failed', error);
      setPhaseBoth('idle');
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
      Alert.alert(t.editor.voiceNoteStartFailed);
    }
  }, [noteId, player, recorder]);

  // Recording without background audio would be cut off by the OS: save it when the app leaves the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') void finishRef.current();
    });
    return () => subscription.remove();
  }, []);

  const load = useCallback((recording: VoiceRecording) => {
    if (!noteId) return false;
    if (loadedIdRef.current !== recording.id) {
      player.replace({ uri: recordingUri(noteId, recording.id) });
      loadedIdRef.current = recording.id;
    }
    return true;
  }, [noteId, player]);

  const open = useCallback((recording: VoiceRecording, autoplay: boolean) => {
    if (phaseRef.current !== 'idle') return;
    if (!load(recording)) return;
    setActive(recording);
    void player.seekTo(0).then(() => { if (autoplay) player.play(); });
  }, [load, player]);

  const close = useCallback(() => {
    player.pause();
    setActive(null);
  }, [player]);

  const togglePlay = useCallback(() => {
    if (!active) return;
    if (status.playing) { player.pause(); return; }
    const atEnd = status.duration > 0 && status.currentTime >= status.duration - 0.05;
    if (atEnd) void player.seekTo(0).then(() => player.play());
    else player.play();
  }, [active, player, status.currentTime, status.duration, status.playing]);

  const seek = useCallback((positionMs: number) => {
    if (!active) return;
    void player.seekTo(Math.max(0, positionMs) / 1000);
  }, [active, player]);

  const seekToStrokeTime = useCallback((strokeTimeMs: number) => {
    if (phaseRef.current !== 'idle') return false;
    const match = recordingForStrokeTime(recordings, strokeTimeMs);
    if (!match || !load(match.recording)) return false;
    setActive(match.recording);
    void player.seekTo(Math.max(0, match.offsetMs - SEEK_LEAD_IN_MS) / 1000).then(() => player.play());
    return true;
  }, [load, player, recordings]);

  const remove = useCallback((recording: VoiceRecording) => {
    if (!noteId) return;
    Alert.alert(t.editor.deleteVoiceNoteTitle, t.editor.deleteVoiceNoteMessage, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => {
          if (loadedIdRef.current === recording.id) {
            // expo-audio's native replace() rejects null (it throws, which is fatal in release),
            // so leave the source loaded; the next load() replaces it.
            player.pause();
            loadedIdRef.current = null;
            setActive(null);
          }
          removeRecording(noteId, recording.id)
            .then(updated => { if (updated) onChangeRef.current(updated); })
            .catch(error => { if (__DEV__) console.warn('[voiceNotes] delete failed', error); });
        },
      },
    ]);
  }, [noteId, player]);

  // A recording removed elsewhere (e.g. an iCloud update) closes the bar.
  useEffect(() => {
    if (active && !recordings.some(r => r.id === active.id)) close();
  }, [active, close, recordings]);

  const positionMs = active ? Math.round((status.currentTime || 0) * 1000) : 0;
  const inkPlayback = useMemo(
    () => (active ? inkPlaybackWindow(active, positionMs) : null),
    [active, positionMs],
  );

  return {
    phase,
    elapsedMs: phase === 'recording' ? recorderState.durationMillis : 0,
    recordings,
    active,
    playing: !!active && status.playing,
    positionMs,
    inkPlayback,
    recordInkTimes: phase === 'recording',
    startRecording,
    stopRecording: finishRecording,
    open,
    close,
    togglePlay,
    seek,
    seekToStrokeTime,
    remove,
  };
}
