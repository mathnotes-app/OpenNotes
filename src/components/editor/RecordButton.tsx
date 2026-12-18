import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { radius } from '../../theme/spacing';
import { t } from '../../i18n';
import {
  formatRecordingClock,
  isRecordingScope,
  recordingElapsedMs,
  reportVoiceFailure,
  toggleVoiceRecording,
  useVoiceRecorder,
} from '../../notebookTools/voiceRecorder';

const RECORDING_RED = '#D93445';

/** Toolbar button that starts and stops a voice note for the open notebook. */
export function RecordButton({ scope, compact }: { scope: string; compact: boolean }) {
  const theme = useTheme();
  const recorder = useVoiceRecorder();
  const active = isRecordingScope(recorder, scope);
  const busy = recorder.status === 'starting' || recorder.status === 'stopping';
  const pressing = useRef(false);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (active && recorder.status === 'recording') {
      pulse.value = withRepeat(withTiming(0.35, { duration: 700 }), -1, true);
    } else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
  }, [active, pulse, recorder.status]);

  const dotStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  const onPress = () => {
    if (pressing.current) return;
    pressing.current = true;
    void Haptics.selectionAsync();
    toggleVoiceRecording(scope)
      .catch(reportVoiceFailure)
      .finally(() => {
        pressing.current = false;
      });
  };

  const elapsed = active ? formatRecordingClock(recordingElapsedMs(recorder, scope)) : undefined;
  return (
    <Pressable
      testID="toolbar-record"
      onPress={onPress}
      disabled={busy && active}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={active ? t.voiceRecorder.stop : t.voiceRecorder.start}
      accessibilityValue={elapsed ? { text: t.voiceRecorder.elapsed(elapsed) } : undefined}
      accessibilityState={{ selected: active, busy }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        {
          backgroundColor: active ? RECORDING_RED : pressed ? theme.colors.surfaceMuted : 'transparent',
        },
      ]}
    >
      {active ? (
        <View style={styles.recordingContent}>
          <View style={styles.stopSquare} />
          <Animated.View style={[styles.liveDot, dotStyle]} />
        </View>
      ) : (
        <Ionicons name="mic-outline" size={compact ? 18 : 20} color={theme.colors.text} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    margin: 1,
  },
  compact: {
    width: 30,
    height: 30,
  },
  recordingContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopSquare: {
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  liveDot: {
    position: 'absolute',
    top: -9,
    right: -9,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
});
