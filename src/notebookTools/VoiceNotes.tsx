import React, { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Pressable, Text, View } from 'react-native';
import { Audio } from 'expo-av';
import * as FS from 'expo-file-system/legacy';
import { voiceDirectory } from './voiceStorage';
import { t } from '../i18n';

const clock = (ms: number) => Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');

export function useVoiceNotes(scope: string, ink: string, accent: string, open: boolean) {
  const dir = voiceDirectory(scope);
  const [clips, setClips] = useState<string[]>([]);
  const [active, setActive] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<Audio.Recording | null>(null);
  const player = useRef<Audio.Sound | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  const refresh = async () => {
    const files = await FS.readDirectoryAsync(dir);
    if (mounted.current) setClips(files.filter(name => /^\d+\.m4a$/.test(name)).sort().reverse());
  };
  async function stop() {
    const recording = recorder.current;
    const sound = player.current;
    recorder.current = null;
    player.current = null;
    if (mounted.current) setActive('');
    if (sound) await sound.unloadAsync();
    if (!recording) return;
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      if (!uri) throw Error('Recording unavailable');
      await FS.moveAsync({ from: uri, to: dir + Date.now() + '.m4a' });
      await refresh();
    } finally {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
    }
  }
  function report() { Alert.alert('Voice notes', 'Could not complete the audio operation. Check permissions and storage.'); }
  useEffect(() => {
    mounted.current = true;

    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') void stop().catch(report);
    });
    return () => { mounted.current = false; sub.remove(); void stop().catch(report); };
  }, [dir]);
  useEffect(() => {
    if (open) void FS.makeDirectoryAsync(dir, { intermediates: true }).then(refresh).catch(report);
  }, [dir, open]);
  async function toggle(name: string) {
    if (busy.current) return;
    busy.current = true;
    try {
      await stop();
      if (name === active || !mounted.current) return;
      setElapsed(0);
      if (name === 'record') {
        if (!(await Audio.requestPermissionsAsync()).granted) {
          Alert.alert('Microphone access needed', 'Allow microphone access in Settings to record voice notes.', [
            { text: t.common.cancel, style: 'cancel' },
            { text: t.editor.cameraSettings, onPress: () => void Linking.openSettings().catch(report) },
          ]);
          return;
        }
        if (!mounted.current) return;
        await FS.makeDirectoryAsync(dir, { intermediates: true });
        await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
        const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY,
          status => { if (mounted.current) setElapsed(status.durationMillis); });
        recorder.current = recording;
      } else {
        await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
        const { sound } = await Audio.Sound.createAsync({ uri: dir + name }, { shouldPlay: true }, status => {
          if (!status.isLoaded || !mounted.current) return;
          setElapsed(status.positionMillis);
          if (status.didJustFinish) void stop().catch(report);
        });
        player.current = sound;
      }
      if (mounted.current && AppState.currentState !== 'background') setActive(name);
      else await stop();
    } catch {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(report);
      report();
    } finally { busy.current = false; }
  }
  return { recording: active === 'record', panel: <View style={{ borderTopWidth: 1, borderColor: '#8884', paddingTop: 18 }}>
    <Text style={{ color: ink, fontWeight: '600' }}>Voice notes</Text>
    <Text style={{ color: ink, opacity: 0.72, marginVertical: 6 }}>Saved with this notebook on this device. Close this panel to write while recording. Reopen to stop and save.</Text>
    <Pressable onPress={() => void toggle('record')} style={{ alignItems: 'center', backgroundColor: '#BE3446', borderRadius: 12, padding: 12, marginVertical: 10 }}>
      <Text style={{ color: 'white', fontWeight: '600' }}>{active === 'record' ? 'Stop and save  ' + clock(elapsed) : 'Record voice note'}</Text>
    </Pressable>
    {clips.map(name => <View key={name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12 }}>
      <Pressable style={{ flex: 1 }} onPress={() => void toggle(name)}>
        <Text style={{ color: accent }}>{active === name ? 'Stop  ' + clock(elapsed) : 'Play  ·  ' + new Date(parseInt(name, 10)).toLocaleString()}</Text>
      </Pressable>
      <Pressable hitSlop={6} onPress={() => Alert.alert('Delete recording permanently?', undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => {
          void (active === name ? stop() : Promise.resolve()).then(() => FS.deleteAsync(dir + name)).then(refresh).catch(report);
        } },
      ])}><Text style={{ color: '#DE4654' }}>Delete</Text></Pressable>
    </View>)}
  </View> };
}
