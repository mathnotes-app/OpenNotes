import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { t } from '../../i18n';
import {
  formatRecordingClock,
  reportVoiceFailure,
  toggleVoiceRecording,
  useRecorderStatus,
  useRecordingSeconds,
} from '../../notebookTools/voiceRecorder';

const RECORDING_RED = '#D93445';

/**
 * Header microphone that starts and stops a voice note for the open note.
 * While recording it turns red with a stop square and a pulsing dot, the only
 * recording indicator in the editor; wide headers also show the elapsed time.
 */
export function RecordButton({ scope, showElapsed }: { scope: string; showElapsed: boolean }) {
  const theme = useTheme();
  const status = useRecorderStatus(scope);
  const seconds = useRecordingSeconds(scope);
  const active = status !== 'idle';
  const elapsed = formatRecordingClock(seconds * 1000);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (status === 'recording') {
      pulse.value = withRepeat(withTiming(0.35, { duration: 700 }), -1, true);
    } else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
  }, [pulse, status]);

  const dotStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <Pressable
      testID="editor-record"
      onPress={() => {
        void Haptics.selectionAsync();
        toggleVoiceRecording(scope).catch(reportVoiceFailure);
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={active ? t.voiceRecorder.stop : t.voiceRecorder.start}
      accessibilityValue={active ? { text: t.voiceRecorder.elapsed(elapsed) } : undefined}
      accessibilityState={{ selected: active, busy: status === 'starting' || status === 'stopping' }}
      style={({ pressed }) => [
        styles.button,
        active && [styles.recording, { backgroundColor: RECORDING_RED }],
        pressed && !active && styles.pressed,
      ]}
    >
      {active ? (
        <>
          <View>
            <View style={styles.stopSquare} />
            <Animated.View style={[styles.liveDot, dotStyle]} />
          </View>
          {showElapsed ? <Text style={styles.elapsed}>{elapsed}</Text> : null}
        </>
      ) : (
        <Ionicons name="mic-outline" size={22} color={theme.colors.accent} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', height: 36, minWidth: 36, borderRadius: radius.sm },
  recording: { flexDirection: 'row', gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radius.pill, height: 30 },
  pressed: { opacity: 0.5 },
  stopSquare: { width: 11, height: 11, borderRadius: 2, backgroundColor: '#FFFFFF' },
  liveDot: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  elapsed: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
