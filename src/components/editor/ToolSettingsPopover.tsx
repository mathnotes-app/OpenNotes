import { resolveInkDisplayAppearance, inkDisplayColor } from '@mathnotes/mobile-ink';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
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
import { typography } from '../../theme/typography';
import { HIGHLIGHTER_COLORS, STROKE_COLORS } from '../../theme/colors';
import { TOOL_BY_TYPE, WIDTH_RANGE } from '../../utils/toolPalette';
import type { SupportedTool } from '../../utils/toolPalette';
import type { DockedEdge } from './FloatingToolbar';
import { InkColorWheel } from './InkColorWheel';
import { HIGHLIGHTER_TIPS, isPresetTool, type HighlighterTip } from '../../toolbar/penPresets';
import { usePreferences } from '../../hooks/Preferences';
import { t } from '../../i18n';
import { POPOVER_PRESET_ROW_HEIGHT, PopoverPresetRow, type PopoverPresetRowProps } from './PopoverPresetRow';

const CARD_WIDTH = 288;
const CARD_PADDING = 12;
const GAP_FROM_ANCHOR = 10;

export interface ToolSettingsAnchor {
  screenX: number;
  screenY: number;
  width: number;
  height: number;
  dockedEdge: DockedEdge;
}

export interface ToolSettingsPopoverProps {
  visible: boolean;
  toolType: SupportedTool;
  width: number;
  color: string;
  eraserMode: string;
  /** Highlighter nib; shown only for the highlighter. */
  tip: HighlighterTip;
  /** Pen drawing the same width at any pressure or tilt; shown only for the pen. */
  evenWidth: boolean;
  anchor: ToolSettingsAnchor | null;
  onChange: (next: { width?: number; color?: string; eraserMode?: string; tip?: HighlighterTip; evenWidth?: boolean }) => void;
  onClose: () => void;
  /** iOS: runs once the popover is fully gone, so another modal can open. */
  onDismiss?: () => void;
  /** Saved presets and Save, shown for the pen, highlighter, crayon and calligraphy pen. */
  presetRow?: PopoverPresetRowProps;
}

const SWITCH_ROW_HEIGHT = 64;

export function ToolSettingsPopover({
  visible,
  toolType,
  width,
  color,
  eraserMode,
  tip,
  evenWidth,
  anchor,
  onChange,
  onClose,
  onDismiss,
  presetRow,
}: ToolSettingsPopoverProps) {
  const theme = useTheme();
  const { returnToPen, setReturnToPen } = usePreferences();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const descriptor = TOOL_BY_TYPE[toolType];
  const [wheel, setWheel] = useState(false);
  useEffect(() => { setWheel(false); }, [visible, toolType]);
  const progress = useSharedValue(0);

  useEffect(() => {
    // Hidden popovers render nothing, so reset instantly; opening starts
    // mostly visible so the card shows on the first frame after the tap.
    progress.value = visible
      ? withTiming(1, { duration: 140, easing: Easing.out(Easing.cubic) })
      : 0;
  }, [progress, visible]);

  const cardStyle = useAnimatedStyle(() => ({
    opacity: 0.6 + progress.value * 0.4,
    transform: [{ scale: 0.97 + progress.value * 0.03 }],
  }));

  const open = visible && anchor !== null;
  return (
    <Modal visible={open} transparent animationType="none" statusBarTranslucent onRequestClose={onClose} onDismiss={onDismiss}>
      {anchor ? renderCard(anchor) : null}
    </Modal>
  );

  function renderCard(anchor: ToolSettingsAnchor) {
    const presets = isPresetTool(toolType) && !wheel ? presetRow : undefined;
    const palette = toolType === 'highlighter' ? HIGHLIGHTER_COLORS : STROKE_COLORS;
    const [minWidth, maxWidth] = WIDTH_RANGE[toolType];

    const estimatedHeight = wheel ? 266 : 110 + (descriptor.supportsColor ? 76 : 0) + (toolType === 'eraser' || toolType === 'highlighter' ? 48 : 0)
      + (descriptor.supportsWidth ? 88 : 0) + (toolType === 'eraser' || toolType === 'pen' ? SWITCH_ROW_HEIGHT : 0) + (presets ? POPOVER_PRESET_ROW_HEIGHT : 0);
    let left = anchor.screenX + anchor.width / 2 - CARD_WIDTH / 2;
    let top = anchor.screenY + anchor.height + GAP_FROM_ANCHOR;

    if (anchor.dockedEdge === 'bottom') {
      top = anchor.screenY - estimatedHeight - GAP_FROM_ANCHOR;
    } else if (anchor.dockedEdge === 'left') {
      left = anchor.screenX + anchor.width + GAP_FROM_ANCHOR;
      top = anchor.screenY + anchor.height / 2 - estimatedHeight / 2;
    } else if (anchor.dockedEdge === 'right') {
      left = anchor.screenX - CARD_WIDTH - GAP_FROM_ANCHOR;
      top = anchor.screenY + anchor.height / 2 - estimatedHeight / 2;
    }

    // A phone in landscape is shorter than the pen's settings; there the card scrolls.
    const maxHeight = screenHeight - insets.top - insets.bottom - spacing.sm - spacing.md;
    const Body = estimatedHeight > maxHeight ? ScrollView : View;

    // Clamp to screen
    left = Math.max(spacing.md, Math.min(screenWidth - CARD_WIDTH - spacing.md, left));
    top = Math.max(
      insets.top + spacing.sm,
      Math.min(screenHeight - estimatedHeight - insets.bottom - spacing.md, top),
    );

    return (
      <View style={StyleSheet.absoluteFill}>
        <Pressable accessibilityRole="button" accessibilityLabel={t.preferences.done} style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View
          style={[
            styles.card,
            {
              left,
              top,
              width: CARD_WIDTH,
              maxHeight,
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.divider,
              shadowColor: theme.colors.cardShadow,
            },
            cardStyle,
          ]}
        >
          <Body>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[typography.footnote, { color: theme.colors.textSecondary }]}>
              {descriptor.label}
            </Text>
            {descriptor.supportsColor && (
              <Pressable testID="toggle-color-wheel" hitSlop={8} onPress={() => setWheel(!wheel)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5 }}>
                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: color,
                  borderWidth: 1, borderColor: theme.colors.divider }} />
                <Text style={{ color: theme.colors.accent }}>{wheel ? t.preferences.done : t.editor.colorWheel}</Text>
              </Pressable>
            )}
          </View>

          {toolType === 'eraser' ? (
            <View style={styles.segment}>
              {(['pixel', 'object'] as const).map((mode) => {
                const active = eraserMode === mode;
                return (
                  <Pressable
                    key={mode}
                    onPress={() => onChange({ eraserMode: mode })}
                    style={[
                      styles.segmentItem,
                      {
                        backgroundColor: active
                          ? theme.colors.accent
                          : theme.colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        typography.callout,
                        {
                          color: active ? '#FFFFFF' : theme.colors.text,
                          fontWeight: '600',
                        },
                      ]}
                    >
                      {mode === 'pixel' ? t.editor.eraserPixel : t.editor.eraserObject}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {toolType === 'highlighter' && !wheel ? (
            <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel={t.highlighterTip.label}>
              {HIGHLIGHTER_TIPS.map((option) => {
                const active = tip === option;
                return (
                  <Pressable key={option} testID={`highlighter-tip-${option}`} accessibilityRole="radio"
                    accessibilityState={{ selected: active, checked: active }}
                    accessibilityLabel={`${t.highlighterTip.label}: ${t.highlighterTip[option]}`}
                    onPress={() => onChange({ tip: option })}
                    style={[styles.segmentItem, styles.tipItem, {
                      backgroundColor: active ? theme.colors.accent : theme.colors.surfaceMuted,
                    }]}>
                    <View style={[option === 'round' ? styles.tipRound : styles.tipChisel,
                      { backgroundColor: active ? '#FFFFFF' : theme.colors.text }]} />
                    <Text style={[typography.callout, { color: active ? '#FFFFFF' : theme.colors.text, fontWeight: '600' }]}>
                      {t.highlighterTip[option]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {descriptor.supportsColor && wheel ? (
            <InkColorWheel color={color} onChange={color => onChange({ color })} />
          ) : descriptor.supportsColor ? (
            <View style={styles.colorsRow}>
              {palette.map((swatch) => (
                <Pressable
                  key={swatch}
                  onPress={() => onChange({ color: swatch })}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: inkDisplayColor(swatch, resolveInkDisplayAppearance(theme.isDark ? 'dark' : 'light')),
                      borderColor:
                        swatch.toLowerCase() === color.toLowerCase()
                          ? theme.colors.accent
                          : theme.colors.divider,
                      borderWidth:
                        swatch.toLowerCase() === color.toLowerCase()
                          ? 2
                          : StyleSheet.hairlineWidth,
                    },
                  ]}
                />
              ))}
            </View>
          ) : null}

          {descriptor.supportsWidth && !wheel ? (
            <WidthControl
              value={width}
              min={minWidth}
              max={maxWidth}
              onChange={(v) => onChange({ width: v })}
              theme={theme}
            />
          ) : null}

          {toolType === 'eraser' ? (
            <PopoverSwitch testID="eraser-return-to-pen" label={t.preferences.returnToPen} detail={t.preferences.returnToPenDetail}
              value={returnToPen} onChange={setReturnToPen} />
          ) : null}
          {toolType === 'pen' && !wheel ? (
            <PopoverSwitch testID="pen-pressure" label={t.penPressure.label} detail={t.penPressure.detail}
              value={!evenWidth} onChange={pressure => onChange({ evenWidth: !pressure })} />
          ) : null}

          {presets ? <PopoverPresetRow {...presets} /> : null}
          </Body>
        </Animated.View>
      </View>
    );
  }
}

function PopoverSwitch({ testID, label, detail, value, onChange }: {
  testID: string; label: string; detail: string; value: boolean; onChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.switchRow, { borderTopColor: theme.colors.divider }]}>
      <View style={styles.switchCopy}>
        <Text style={[typography.callout, { color: theme.colors.text, fontWeight: '600' }]}>{label}</Text>
        <Text style={[typography.caption, { color: theme.colors.textSecondary }]}>{detail}</Text>
      </View>
      <Switch testID={testID} accessibilityLabel={label} accessibilityHint={detail} value={value} onValueChange={onChange} />
    </View>
  );
}

function WidthControl({
  value,
  min,
  max,
  onChange,
  theme,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  theme: ReturnType<typeof useTheme>;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [preview, setPreview] = useState(value);
  const latest = useRef({ min, max, trackWidth, onChange, preview, value });
  latest.current = { min, max, trackWidth, onChange, preview, value };
  const startX = useRef(0);
  useEffect(() => { setPreview(value); }, [value, min, max]);
  const positionToValue = (x: number) => {
    const state = latest.current;
    const fraction = Math.max(0, Math.min(1, (x - 12) / Math.max(1, state.trackWidth - 24)));
    return Math.round((state.min + fraction * (state.max - state.min)) * 2) / 2;
  };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: event => {
      startX.current = event.nativeEvent.locationX;
      const next = positionToValue(startX.current);
      latest.current.preview = next;
      setPreview(next);
    },
    onPanResponderMove: (_event, gesture) => {
      const next = positionToValue(startX.current + gesture.dx);
      latest.current.preview = next;
      setPreview(next);
    },
    onPanResponderRelease: () => latest.current.onChange(latest.current.preview),
    onPanResponderTerminate: () => setPreview(latest.current.value),
  }), []);
  const steps = 6;
  const stride = (max - min) / (steps - 1);
  const stops = Array.from({ length: steps }, (_, i) => Math.round(min + i * stride));
  const maxVisual = 28;
  const fraction = Math.max(0, Math.min(1, (preview - min) / Math.max(1, max - min)));
  return <View>
    <View style={styles.sliderRow}>
      {stops.map((w) => {
        const active = Math.abs(w - value) < 0.01;
        const t = (w - min) / Math.max(1, max - min);
        const size = 6 + t * maxVisual;
        return (
          <Pressable
            key={w}
            onPress={() => onChange(w)}
            style={({ pressed }) => [
              styles.widthStop,
              {
                backgroundColor: pressed ? theme.colors.surfaceMuted : 'transparent',
                borderColor: active ? theme.colors.accent : 'transparent',
              },
            ]}
          >
            <View
              style={{
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: theme.colors.text,
              }}
            />
          </Pressable>
        );
      })}
    </View>
    <View style={styles.widthLabel}>
      <Text style={[typography.caption, { color: theme.colors.textSecondary }]}>{t.preferences.size}</Text>
      <Text style={[typography.caption, { color: theme.colors.textSecondary }]}>{preview}</Text>
    </View>
    <View accessible testID="tool-width-slider" accessibilityRole="adjustable" accessibilityLabel={t.preferences.size}
      accessibilityValue={{ min, max, now: preview }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => onChange(Math.max(min, Math.min(max, value + (nativeEvent.actionName === 'increment' ? 0.5 : -0.5))))}
      onLayout={event => setTrackWidth(event.nativeEvent.layout.width)} {...pan.panHandlers} style={styles.sliderTouch}>
      <View pointerEvents="none" style={[styles.sliderTrack, { backgroundColor: theme.colors.divider }]} />
      <View pointerEvents="none" style={[styles.sliderFill, { width: Math.max(0, (trackWidth - 24) * fraction), backgroundColor: theme.colors.accent }]} />
      <View pointerEvents="none" style={[styles.sliderThumb, { left: Math.max(0, (trackWidth - 24) * fraction), backgroundColor: theme.colors.accent }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    padding: CARD_PADDING,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 1,
    shadowRadius: 14,
    elevation: 16,
  },
  segment: {
    flexDirection: 'row',
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: radius.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchCopy: { flex: 1, gap: 2 },
  tipItem: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs },
  tipRound: { width: 12, height: 12, borderRadius: 6 },
  tipChisel: { width: 5, height: 14, borderRadius: 1, transform: [{ rotate: '20deg' }] },
  colorsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  swatch: {
    width: 30,
    height: 30,
    borderRadius: 999,
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  widthStop: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 2,
  },
  widthLabel: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  sliderTouch: { height: 40, justifyContent: 'center' },
  sliderTrack: { position: 'absolute', left: 12, right: 12, height: 4, borderRadius: 2 },
  sliderFill: { position: 'absolute', left: 12, height: 4, borderRadius: 2 },
  sliderThumb: { position: 'absolute', width: 24, height: 24, borderRadius: 12 },
});
