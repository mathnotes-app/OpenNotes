import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import * as FS from 'expo-file-system/legacy';
import { voiceDirectory } from './voiceStorage';
import {
  formatRecordingClock as clock,
  onVoiceNoteSaved,
  registerPlaybackStopper,
  reportVoiceFailure as report,
  stopVoiceRecording,
} from './voiceRecorder';
import { useTheme } from '../hooks/useTheme';
import { spacing } from '../theme/spacing';
import { t } from '../i18n';

const CLIP_NAME = /^\d+\.m4a$/;

/**
 * Saved recordings of one note, with playback. Recording itself starts and
 * stops from the microphone in the editor header. Playback keeps going after
 * the note menu closes and stops when the note closes or the app goes to the
 * background.
 */
export function useVoiceNotes(scope: string, open: boolean) {
  const dir = voiceDirectory(scope);
  const [clips, setClips] = useState<string[]>([]);
  const [playing, setPlaying] = useState('');
  const [position, setPosition] = useState(0);
  const player = useRef<Audio.Sound | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const refresh = useCallback(async () => {
    const files = await FS.readDirectoryAsync(dir);
    if (mounted.current) setClips(files.filter(name => CLIP_NAME.test(name)).sort().reverse());
  }, [dir]);
  const stopPlayback = useCallback(async () => {
    const sound = player.current;
    player.current = null;
    if (mounted.current) setPlaying('');
    if (sound) await sound.unloadAsync();
  }, []);
  useEffect(() => {
    mounted.current = true;
    const unregister = registerPlaybackStopper(stopPlayback);
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') void stopPlayback().catch(report);
    });
    return () => {
      mounted.current = false;
      unregister();
      sub.remove();
      void stopPlayback().catch(report);
    };
  }, [stopPlayback]);
  useEffect(() => onVoiceNoteSaved(saved => {
    if (saved === scope && open) void refresh().catch(report);
  }), [open, refresh, scope]);
  useEffect(() => {
    if (open) void FS.makeDirectoryAsync(dir, { intermediates: true }).then(refresh).catch(report);
  }, [dir, open, refresh]);

  async function togglePlayback(name: string) {
    const wasPlaying = name === playing;
    await stopPlayback();
    if (wasPlaying || !mounted.current) return;
    await stopVoiceRecording();
    setPosition(0);
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
    const { sound } = await Audio.Sound.createAsync({ uri: dir + name }, { shouldPlay: true }, status => {
      if (!status.isLoaded || !mounted.current) return;
      setPosition(status.positionMillis);
      if (status.didJustFinish) void stopPlayback().catch(report);
    });
    player.current = sound;
    if (mounted.current && AppState.currentState !== 'background') setPlaying(name);
    else await stopPlayback();
  }

  async function remove(name: string) {
    if (playing === name) await stopPlayback();
    await FS.deleteAsync(dir + name);
    await refresh();
  }

  function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    action().catch(report).finally(() => { busy.current = false; });
  }

  return {
    clips,
    playing,
    position,
    toggle: (name: string) => run(() => togglePlayback(name)),
    confirmDelete: (name: string) => Alert.alert(t.recordings.deleteTitle, undefined, [
      { text: t.common.cancel, style: 'cancel' },
      { text: t.common.delete, style: 'destructive', onPress: () => run(() => remove(name)) },
    ]),
  };
}

export type VoiceNotes = ReturnType<typeof useVoiceNotes>;

/** Recording time from the clip's file name (its start time in milliseconds). */
function recordedAt(name: string): string {
  return new Date(parseInt(name, 10)).toLocaleString();
}

/** One row per saved recording: play or stop, and delete. */
export function RecordingsList({ voice }: { voice: VoiceNotes }) {
  const theme = useTheme();
  return <View>
    {voice.clips.map((name, index) => {
      const active = voice.playing === name;
      const when = recordedAt(name);
      return <View key={name} style={[styles.row, index > 0 && { borderTopColor: theme.colors.divider, borderTopWidth: StyleSheet.hairlineWidth }]}>
        <Pressable testID={`recording-play-${index}`} accessibilityRole="button"
          accessibilityLabel={active ? t.recordings.stop(when) : t.recordings.play(when)}
          onPress={() => voice.toggle(name)} style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
          <Ionicons name={active ? 'stop-circle' : 'play-circle'} size={26} color={theme.colors.accent} />
          <View style={styles.copy}>
            <Text numberOfLines={1} style={[styles.when, { color: theme.colors.text }]}>{when}</Text>
            {active ? <Text style={[styles.clock, { color: theme.colors.textSecondary }]}>{clock(voice.position)}</Text> : null}
          </View>
        </Pressable>
        <Pressable testID={`recording-delete-${index}`} accessibilityRole="button" accessibilityLabel={t.recordings.delete(when)}
          hitSlop={8} onPress={() => voice.confirmDelete(name)} style={({ pressed }) => pressed && styles.pressed}>
          <Ionicons name="trash-outline" size={20} color={theme.colors.destructive} />
        </Pressable>
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 52 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  copy: { flex: 1 },
  when: { fontSize: 15 },
  clock: { fontSize: 13, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.5 },
});
