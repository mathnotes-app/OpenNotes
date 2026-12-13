import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';

import type { VoiceNotes } from '../../hooks/useVoiceNotes';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { formatDuration } from '../../utils/voiceNotes';

const RECORDING_RED = '#FF3B30';

/**
 * Voice note controls floating over the bottom of the canvas: a recording pill
 * while recording, a player while a recording is open, otherwise a small
 * button that opens the note's recordings.
 */
export function RecordingsBar({ voice, bottomInset }: { voice: VoiceNotes; bottomInset: number }) {
  const { colors } = useTheme();
  const surface = { backgroundColor: colors.toolbarBackground, borderColor: colors.toolbarBorder, shadowColor: colors.toolbarShadow };

  if (voice.phase !== 'idle') {
    const busy = voice.phase !== 'recording';
    return (
      <View pointerEvents="box-none" style={[styles.host, { bottom: bottomInset + 16 }]}>
        <View testID="voice-recording-pill" style={[styles.pill, surface]}>
          <View style={[styles.dot, { opacity: busy ? 0.4 : 1 }]} />
          <Text style={[styles.time, { color: colors.text }]} accessibilityLiveRegion="polite">
            {t.editor.recordingLabel(formatDuration(voice.elapsedMs))}
          </Text>
          <Pressable testID="voice-stop" accessibilityRole="button" accessibilityLabel={t.editor.stopRecording}
            disabled={busy} onPress={() => void voice.stopRecording()} hitSlop={8}
            style={({ pressed }) => [styles.stop, (pressed || busy) && { opacity: 0.5 }]}>
            <View style={styles.stopSquare} />
          </Pressable>
        </View>
      </View>
    );
  }

  if (!voice.active) {
    if (!voice.recordings.length) return null;
    const latest = voice.recordings[voice.recordings.length - 1];
    return (
      <View pointerEvents="box-none" style={[styles.host, styles.leading, { bottom: bottomInset + 16 }]}>
        <Pressable testID="voice-notes-open" accessibilityRole="button"
          accessibilityLabel={`${t.editor.voiceNotes}, ${voice.recordings.length}`}
          onPress={() => voice.open(latest, false)} hitSlop={6}
          style={({ pressed }) => [styles.chipButton, surface, pressed && { opacity: 0.6 }]}>
          <Ionicons name="mic-outline" size={18} color={colors.accent} />
          <Text style={[styles.count, { color: colors.text }]}>{voice.recordings.length}</Text>
        </Pressable>
      </View>
    );
  }

  return <Player voice={voice} bottomInset={bottomInset} />;
}

function Player({ voice, bottomInset }: { voice: VoiceNotes; bottomInset: number }) {
  const { colors } = useTheme();
  const active = voice.active!;
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const trackWidth = useRef(1);
  const position = scrubMs ?? voice.positionMs;
  const fraction = active.durationMs > 0 ? Math.min(1, position / active.durationMs) : 0;
  const index = voice.recordings.findIndex(r => r.id === active.id);

  const scrubTo = (event: GestureResponderEvent) => {
    const x = Math.min(trackWidth.current, Math.max(0, event.nativeEvent.locationX));
    const next = Math.round((x / trackWidth.current) * active.durationMs);
    setScrubMs(next);
    return next;
  };

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: bottomInset + 16 }]}>
      <View testID="voice-player" style={[styles.panel, {
        backgroundColor: colors.toolbarBackground, borderColor: colors.toolbarBorder, shadowColor: colors.toolbarShadow,
      }]}>
        {voice.recordings.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {voice.recordings.map((recording, i) => {
              const selected = recording.id === active.id;
              return (
                <Pressable key={recording.id} accessibilityRole="button" accessibilityState={{ selected }}
                  onPress={() => voice.open(recording, true)}
                  style={[styles.chip, { backgroundColor: selected ? colors.accent : colors.surfaceMuted }]}>
                  <Text style={[styles.chipText, { color: selected ? '#FFFFFF' : colors.text }]}>
                    {t.editor.voiceNoteTitle(i + 1)} · {formatDuration(recording.durationMs)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        <View style={styles.row}>
          <Pressable testID="voice-play" accessibilityRole="button"
            accessibilityLabel={voice.playing ? t.editor.pauseVoiceNote : t.editor.playVoiceNote}
            onPress={voice.togglePlay} hitSlop={8} style={styles.iconButton}>
            <Ionicons name={voice.playing ? 'pause' : 'play'} size={24} color={colors.accent} />
          </Pressable>
          <View
            testID="voice-scrubber"
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={voice.recordings.length > 1 ? t.editor.voiceNoteTitle(index + 1) : t.editor.voiceNotes}
            accessibilityValue={{ text: `${formatDuration(position)} / ${formatDuration(active.durationMs)}` }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={event => {
              const step = event.nativeEvent.actionName === 'increment' ? 5_000 : -5_000;
              voice.seek(Math.min(active.durationMs, Math.max(0, voice.positionMs + step)));
            }}
            onLayout={event => { trackWidth.current = Math.max(1, event.nativeEvent.layout.width); }}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={scrubTo}
            onResponderMove={scrubTo}
            onResponderRelease={event => { voice.seek(scrubTo(event)); setScrubMs(null); }}
            onResponderTerminate={() => setScrubMs(null)}
            style={styles.track}
          >
            <View pointerEvents="none" style={[styles.rail, { backgroundColor: colors.divider }]} />
            <View pointerEvents="none" style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: colors.accent }]} />
            <View pointerEvents="none" style={[styles.knob, { left: `${fraction * 100}%`, backgroundColor: colors.accent }]} />
          </View>
          <Text style={[styles.time, styles.clock, { color: colors.textSecondary }]}>
            {formatDuration(position)} / {formatDuration(active.durationMs)}
          </Text>
          <Pressable testID="voice-delete" accessibilityRole="button" accessibilityLabel={t.common.delete}
            onPress={() => voice.remove(active)} hitSlop={8} style={styles.iconButton}>
            <Ionicons name="trash-outline" size={20} color={colors.destructive} />
          </Pressable>
          <Pressable testID="voice-close" accessibilityRole="button" accessibilityLabel={t.editor.closeVoiceNote}
            onPress={voice.close} hitSlop={8} style={styles.iconButton}>
            <Ionicons name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        </View>
        <Text style={[styles.hint, { color: colors.textTertiary }]} numberOfLines={1}>{t.editor.voiceNoteHint}</Text>
      </View>
    </View>
  );
}

const shadow = { shadowOffset: { width: 0, height: 4 }, shadowOpacity: 1, shadowRadius: 12, elevation: 6 };

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  leading: { alignItems: 'flex-start' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6, paddingVertical: 6,
    borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, ...shadow,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: RECORDING_RED },
  time: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  stop: { width: 32, height: 32, borderRadius: 16, backgroundColor: RECORDING_RED, alignItems: 'center', justifyContent: 'center' },
  stopSquare: { width: 11, height: 11, borderRadius: 2, backgroundColor: '#FFFFFF' },
  chipButton: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 36,
    borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, ...shadow,
  },
  count: { fontSize: 14, fontWeight: '600' },
  panel: {
    width: '100%', maxWidth: 560, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10, paddingVertical: 8, gap: 4, ...shadow,
  },
  chips: { gap: 6, paddingHorizontal: 2, paddingBottom: 4 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  chipText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 32, justifyContent: 'center' },
  rail: { height: 4, borderRadius: 2 },
  fill: { position: 'absolute', left: 0, height: 4, borderRadius: 2 },
  knob: { position: 'absolute', width: 14, height: 14, borderRadius: 7, marginLeft: -7 },
  clock: { minWidth: 92, textAlign: 'right' },
  hint: { fontSize: 12, textAlign: 'center' },
});
