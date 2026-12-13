import { Ionicons } from '@expo/vector-icons';
import { forwardRef, useImperativeHandle, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

export interface PullToAddPageIndicatorRef {
  /** Pull progress past the end of the document, 0 (none) to 1 (release adds a page). */
  setProgress: (progress: number) => void;
}

/**
 * Pill at the bottom of the canvas that appears while the user pulls past the
 * last page. Progress is pushed imperatively so a pull does not re-render the
 * note screen; React state changes only when the label flips.
 */
export const PullToAddPageIndicator = forwardRef<PullToAddPageIndicatorRef, { bottomInset: number }>(
  function PullToAddPageIndicator({ bottomInset }, ref) {
    const { colors } = useTheme();
    const progress = useSharedValue(0);
    const [armed, setArmed] = useState(false);

    useImperativeHandle(ref, () => ({
      setProgress: (next: number) => {
        const value = Math.min(1, Math.max(0, Number.isFinite(next) ? next : 0));
        progress.value = value === 0 ? withTiming(0, { duration: 160 }) : value;
        setArmed(value >= 1);
      },
    }), [progress]);

    const animatedStyle = useAnimatedStyle(() => ({
      opacity: Math.min(1, progress.value * 2),
      transform: [{ translateY: (1 - progress.value) * 24 }, { scale: 0.9 + progress.value * 0.1 }],
    }));

    return (
      <View pointerEvents="none" style={[styles.container, { bottom: bottomInset + 20 }]}>
        <Animated.View
          testID="pull-to-add-page"
          accessibilityLiveRegion="polite"
          style={[
            styles.pill,
            { backgroundColor: armed ? colors.accent : colors.toolbarBackground, borderColor: colors.toolbarBorder },
            animatedStyle,
          ]}
        >
          <Ionicons name={armed ? 'add-circle' : 'arrow-up'} size={16} color={armed ? '#FFFFFF' : colors.text} />
          <Text style={[styles.label, { color: armed ? '#FFFFFF' : colors.text }]}>
            {armed ? t.editor.releaseToAddPage : t.editor.pullToAddPage}
          </Text>
        </Animated.View>
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: { fontSize: 14, fontWeight: '600' },
});
