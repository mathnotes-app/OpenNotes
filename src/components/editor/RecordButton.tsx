import React, { useEffect } from 'react';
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
import { t } from '../../i18n';
import { toolbarButtonStyles, toolbarIconSize } from './toolbarButtonStyles';
import {
  formatRecordingClock,
  reportVoiceFailure,
  toggleVoiceRecording,
  useRecorderStatus,
  useRecordingSeconds,
} from '../../notebookTools/voiceRecorder';

const RECORDING_RED = '#D93445';

/** Toolbar button that starts and stops a voice note for the open notebook. */
export function RecordButton({ scope, compact }: { scope: string; compact: boolean }) {
  const theme = useTheme();
  const status = useRecorderStatus(scope);
  const seconds = useRecordingSeconds(scope);
  const active = status !== 'idle';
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
      testID="toolbar-record"
      onPress={() => {
        void Haptics.selectionAsync();
        toggleVoiceRecording(scope).catch(reportVoiceFailure);
      }}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={active ? t.voiceRecorder.stop : t.voiceRecorder.start}
      accessibilityValue={active ? { text: t.voiceRecorder.elapsed(formatRecordingClock(seconds * 1000)) } : undefined}
      accessibilityState={{ selected: active, busy: status === 'starting' || status === 'stopping' }}
      style={({ pressed }) => [
        toolbarButtonStyles.button,
        compact && toolbarButtonStyles.compact,
        { backgroundColor: active ? RECORDING_RED : pressed ? theme.colors.surfaceMuted : 'transparent' },
      ]}
    >
      {active ? (
        <View style={styles.recordingContent}>
          <View style={styles.stopSquare} />
          <Animated.View style={[styles.liveDot, dotStyle]} />
        </View>
      ) : (
        <Ionicons name="mic-outline" size={toolbarIconSize(compact)} color={theme.colors.text} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
