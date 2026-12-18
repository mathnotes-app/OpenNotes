import React, { useCallback, useEffect, useRef } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  onDismiss?: () => void;
  children: React.ReactNode;
  topInsetOverride?: number;
}

// The card is already near its resting place on the first frame after a tap,
// so the sheet reads as open immediately; the short settle is polish only.
const OPEN_TRAVEL = 56;
const OPEN_MS = 160;
const SCRIM_START = 0.45;

/**
 * iOS cannot present a dialog, picker or alert while a sheet is still
 * dismissing. `closeThen` closes the sheet and runs the action once it is gone
 * (immediately on other platforms); pass `onDismiss` to the Sheet.
 */
export function useCloseThen(close: () => void) {
  const pending = useRef<(() => void) | null>(null);
  const closeThen = useCallback((action: () => void) => {
    if (Platform.OS !== 'ios') {
      close();
      action();
      return;
    }
    pending.current = action;
    close();
  }, [close]);
  const onDismiss = useCallback(() => {
    const action = pending.current;
    pending.current = null;
    action?.();
  }, []);
  return { closeThen, onDismiss };
}

export function Sheet({ visible, onClose, onDismiss, children }: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = visible
      ? withTiming(1, { duration: OPEN_MS, easing: Easing.out(Easing.cubic) })
      : 0;
  }, [progress, visible]);

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: SCRIM_START + (1 - SCRIM_START) * progress.value,
  }));

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * OPEN_TRAVEL }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <View style={StyleSheet.absoluteFill}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: theme.colors.overlayScrim },
            scrimStyle,
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surfaceElevated,
              maxHeight: height - insets.top - spacing.md,
              paddingBottom: insets.bottom + spacing.lg,
              shadowColor: theme.colors.cardShadow,
            },
            cardStyle,
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.divider }]} />
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 24,
  },
  handle: {
    width: 36,
    height: 5,
    borderRadius: radius.pill,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
});
