import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, Text, View } from 'react-native';
import { Audio } from 'expo-av';
import * as FS from 'expo-file-system/legacy';
import { voiceDirectory } from './voiceStorage';
import {
  formatRecordingClock as clock,
  onVoiceNoteSaved,
  registerPlaybackStopper,
  reportVoiceFailure as report,
  stopVoiceRecording,
  toggleVoiceRecording,
  useRecorderStatus,
  useRecordingSeconds,
} from './voiceRecorder';

function RecordLabel({ scope }: { scope: string }) {
  const seconds = useRecordingSeconds(scope);
  return <Text style={{ color: 'white', fontWeight: '600' }}>{'Stop and save  ' + clock(seconds * 1000)}</Text>;
}

export function useVoiceNotes(scope: string, ink: string, accent: string, open: boolean) {
  const dir = voiceDirectory(scope);
  // The editor pane that owns this notebook saves an active recording when it closes.
  const recording = useRecorderStatus(scope) !== 'idle';
  const [clips, setClips] = useState<string[]>([]);
  const [playing, setPlaying] = useState('');
  const [position, setPosition] = useState(0);
  const player = useRef<Audio.Sound | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const refresh = useCallback(async () => {
    const files = await FS.readDirectoryAsync(dir);
    if (mounted.current) setClips(files.filter(name => /^\d+\.m4a$/.test(name)).sort().reverse());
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
  async function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } catch {
      report();
    } finally { busy.current = false; }
  }
  return { recording, panel: <View style={{ borderTopWidth: 1, borderColor: '#8884', paddingTop: 18 }}>
    <Text style={{ color: ink, fontWeight: '600' }}>Voice notes</Text>
    <Text style={{ color: ink, opacity: 0.72, marginVertical: 6 }}>Saved with this notebook on this device. Close this panel to write while recording. Reopen to stop and save.</Text>
    <Pressable onPress={() => void run(() => toggleVoiceRecording(scope))} style={{ alignItems: 'center', backgroundColor: '#BE3446', borderRadius: 12, padding: 12, marginVertical: 10 }}>
      {recording ? <RecordLabel scope={scope} /> : <Text style={{ color: 'white', fontWeight: '600' }}>Record voice note</Text>}
    </Pressable>
    {clips.map(name => <View key={name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12 }}>
      <Pressable style={{ flex: 1 }} onPress={() => void run(() => togglePlayback(name))}>
        <Text style={{ color: accent }}>{playing === name ? 'Stop  ' + clock(position) : 'Play  ·  ' + new Date(parseInt(name, 10)).toLocaleString()}</Text>
      </Pressable>
      <Pressable hitSlop={6} onPress={() => Alert.alert('Delete recording permanently?', undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => {
          void (playing === name ? stopPlayback() : Promise.resolve()).then(() => FS.deleteAsync(dir + name)).then(refresh).catch(report);
        } },
      ])}><Text style={{ color: '#DE4654' }}>Delete</Text></Pressable>
    </View>)}
  </View> };
}
