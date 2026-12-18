import { resolveInkDisplayAppearance, inkDisplayColor } from '@mathnotes/mobile-ink';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { ToolButton } from './ToolButton';
import { PresetStrip } from './PresetStrip';
import { RecordButton } from './RecordButton';
import {
  TOOLBAR_PAD_COMPACT,
  TOOLBAR_PAD,
  clampedDragPosition,
  dockedPosition,
  estimatedBarSize,
  isCompactFor,
  nearestEdge,
  optionalSlots,
  orientationForEdge,
  resolveDockedEdge,
  type DockInsets,
  type DockedEdge,
  type Size,
  type ToolbarContent,
} from './toolbarDocking';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { TOOL_DESCRIPTORS } from '../../utils/toolPalette';
import type { SupportedTool, ToolDescriptor } from '../../utils/toolPalette';
import type { PenPreset } from '../../toolbar/penPresets';
import { t } from '../../i18n';

export type { DockedEdge, ToolbarOrientation } from './toolbarDocking';

const DRAG_ACTIVATE_DISTANCE = 8;
const SPRING = { damping: 26, stiffness: 260 };

// Tools, the presets menu button, record, finger drawing, undo and redo, with
// a divider before and after the preset group. Preset buttons are optional
// and fill whatever room is left.
const CONTENT: ToolbarContent = { buttons: TOOL_DESCRIPTORS.length + 5, dividers: 2 };

export interface ToolbarButtonAnchor {
  toolType: SupportedTool;
  screenX: number;
  screenY: number;
  width: number;
  height: number;
  dockedEdge: DockedEdge;
}

export type ToolbarAnchorResolver = (toolType: SupportedTool) => ToolbarButtonAnchor;

export interface FloatingToolbarProps {
  activeTool: SupportedTool;
  toolColors: Record<SupportedTool, string>;
  topInset: number;
  onToolPress: (tool: ToolDescriptor, alreadyActive: boolean, anchor: ToolbarButtonAnchor) => void;
  onToolLongPress: (tool: ToolDescriptor, anchor: ToolbarButtonAnchor) => void;
  fingerDrawingEnabled: boolean;
  onToggleFingerDrawing: () => void;
  historyEnabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** Width of the hosting pane before it is measured (split view). */
  containerWidth?: number;
  screenOffsetX?: number;
  /** Notebook that the record button saves voice notes into. */
  voiceScope: string;
  presets: readonly PenPreset[];
  activePresetId: string | null;
  onSelectPreset: (preset: PenPreset) => void;
  onPresetLongPress: (preset: PenPreset) => void;
  onOpenPresetMenu: () => void;
  /** Receives a function that locates a tool button, for popovers opened from elsewhere. */
  anchorRef?: React.MutableRefObject<ToolbarAnchorResolver | null>;
}

interface ButtonLayout {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

function sameSize(a: Size, b: Size) {
  return a.width === b.width && a.height === b.height;
}

export function FloatingToolbar({
  activeTool,
  toolColors,
  topInset,
  onToolPress,
  onToolLongPress,
  fingerDrawingEnabled,
  onToggleFingerDrawing,
  historyEnabled = true,
  onUndo,
  onRedo,
  containerWidth,
  screenOffsetX = 0,
  voiceScope,
  presets,
  activePresetId,
  onSelectPreset,
  onPresetLongPress,
  onOpenPresetMenu,
  anchorRef,
}: FloatingToolbarProps) {
  const theme = useTheme();
  const safeArea = useSafeAreaInsets();
  const windowSize = useWindowDimensions();

  // The toolbar is placed in the coordinate space of its own host view, which
  // is measured below. Window dimensions are only a first-frame estimate: on
  // iPad they can lag a rotation or Stage Manager resize, which used to leave
  // a side-docked toolbar stranded mid-screen.
  const [container, setContainer] = useState<Size>(() => ({
    width: containerWidth ?? windowSize.width,
    height: windowSize.height,
  }));
  const [preferredEdge, setPreferredEdge] = useState<DockedEdge>('top');
  const dockInsets = useMemo<DockInsets>(
    () => ({ top: topInset, bottom: safeArea.bottom, left: safeArea.left, right: safeArea.right }),
    [safeArea.bottom, safeArea.left, safeArea.right, topInset],
  );
  const dockedEdge = resolveDockedEdge(preferredEdge, container, dockInsets, CONTENT);
  const isVertical = orientationForEdge(dockedEdge) === 'vertical';
  const compact = isCompactFor(dockedEdge, container);
  const presetSlots = Math.min(presets.length, optionalSlots(dockedEdge, container, dockInsets, CONTENT));

  const containerRef = useRef(container);
  const insetsRef = useRef(dockInsets);
  const preferredRef = useRef(preferredEdge);
  const measuredBarRef = useRef<Size | null>(null);
  const lastSnapAnimatedRef = useRef(false);
  const buttonLayoutsRef = useRef<Map<string, ButtonLayout>>(new Map());
  containerRef.current = container;
  insetsRef.current = dockInsets;

  const initial = dockedPosition(dockedEdge, estimatedBarSize(dockedEdge, container, CONTENT), container, dockInsets);
  const translateX = useSharedValue(initial.x);
  const translateY = useSharedValue(initial.y);
  const dragStartX = useSharedValue(initial.x);
  const dragStartY = useSharedValue(initial.y);
  const barWidth = useSharedValue(0);
  const barHeight = useSharedValue(0);
  const containerW = useSharedValue(container.width);
  const containerH = useSharedValue(container.height);
  const insetTop = useSharedValue(dockInsets.top);
  const insetBottom = useSharedValue(dockInsets.bottom);
  const insetLeft = useSharedValue(dockInsets.left);
  const insetRight = useSharedValue(dockInsets.right);

  const currentEdge = useCallback(
    () => resolveDockedEdge(preferredRef.current, containerRef.current, insetsRef.current, CONTENT),
    [],
  );

  const barSizeFor = useCallback((edge: DockedEdge): Size => {
    const measured = measuredBarRef.current;
    const horizontal = orientationForEdge(edge) === 'horizontal';
    if (measured && (measured.width >= measured.height) === horizontal) return measured;
    return estimatedBarSize(edge, containerRef.current, CONTENT);
  }, []);

  const snap = useCallback(
    (animated: boolean) => {
      const edge = currentEdge();
      const bar = barSizeFor(edge);
      const next = dockedPosition(edge, bar, containerRef.current, insetsRef.current);
      lastSnapAnimatedRef.current = animated;
      dragStartX.value = next.x;
      dragStartY.value = next.y;
      if (animated) {
        translateX.value = withSpring(next.x, SPRING);
        translateY.value = withSpring(next.y, SPRING);
      } else {
        translateX.value = next.x;
        translateY.value = next.y;
      }
    },
    [barSizeFor, currentEdge, dragStartX, dragStartY, translateX, translateY],
  );

  // Any container or inset change (rotation, split view, Stage Manager)
  // re-docks immediately to the preferred edge, or its fallback when it no
  // longer fits.
  useEffect(() => {
    containerW.value = container.width;
    containerH.value = container.height;
    insetTop.value = dockInsets.top;
    insetBottom.value = dockInsets.bottom;
    insetLeft.value = dockInsets.left;
    insetRight.value = dockInsets.right;
    snap(false);
  }, [container, containerH, containerW, dockInsets, insetBottom, insetLeft, insetRight, insetTop, snap]);

  useEffect(() => {
    buttonLayoutsRef.current.clear();
  }, [dockedEdge]);

  const handleContainerLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (!width || !height) return;
    const next = { width, height };
    setContainer((previous) => (sameSize(previous, next) ? previous : next));
  };

  const handlePillLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (!width || !height) return;
    measuredBarRef.current = { width, height };
    barWidth.value = width;
    barHeight.value = height;
    snap(lastSnapAnimatedRef.current);
  };

  const finishDrag = useCallback(
    (edge: DockedEdge) => {
      preferredRef.current = edge;
      setPreferredEdge(edge);
      snap(true);
      if (Platform.OS === 'ios') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    [snap],
  );

  const cancelDrag = useCallback(() => snap(true), [snap]);

  const dragGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(DRAG_ACTIVATE_DISTANCE)
        .onBegin(() => {
          'worklet';
          dragStartX.value = translateX.value;
          dragStartY.value = translateY.value;
        })
        .onUpdate((evt) => {
          'worklet';
          const next = clampedDragPosition(
            { x: dragStartX.value + evt.translationX, y: dragStartY.value + evt.translationY },
            { width: barWidth.value, height: barHeight.value },
            { width: containerW.value, height: containerH.value },
            { top: insetTop.value, bottom: insetBottom.value, left: insetLeft.value, right: insetRight.value },
          );
          translateX.value = next.x;
          translateY.value = next.y;
        })
        .onEnd((_evt, success) => {
          'worklet';
          if (!success) return;
          const edge = nearestEdge(
            { x: translateX.value, y: translateY.value },
            { width: barWidth.value, height: barHeight.value },
            { width: containerW.value, height: containerH.value },
            { top: insetTop.value, bottom: insetBottom.value, left: insetLeft.value, right: insetRight.value },
          );
          runOnJS(finishDrag)(edge);
        })
        .onFinalize((_evt, success) => {
          'worklet';
          if (!success) runOnJS(cancelDrag)();
        }),
    [
      barHeight, barWidth, cancelDrag, containerH, containerW, dragStartX, dragStartY, finishDrag,
      insetBottom, insetLeft, insetRight, insetTop, translateX, translateY,
    ],
  );

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }],
  }));

  const registerButtonLayout = useCallback((key: string, layout: ButtonLayout) => {
    buttonLayoutsRef.current.set(key, layout);
  }, []);

  const anchorFor = useCallback<ToolbarAnchorResolver>(
    (toolType) => {
      const layout = buttonLayoutsRef.current.get(toolType);
      const edge = currentEdge();
      const bar = barSizeFor(edge);
      const x = translateX.value;
      const y = translateY.value;
      if (!layout) {
        return { toolType, screenX: screenOffsetX + x + bar.width / 2, screenY: y + bar.height / 2, width: 0, height: 0, dockedEdge: edge };
      }
      return {
        toolType,
        screenX: screenOffsetX + x + layout.offsetX,
        screenY: y + layout.offsetY,
        width: layout.width,
        height: layout.height,
        dockedEdge: edge,
      };
    },
    [barSizeFor, currentEdge, screenOffsetX, translateX, translateY],
  );

  useEffect(() => {
    if (!anchorRef) return;
    anchorRef.current = anchorFor;
    return () => {
      anchorRef.current = null;
    };
  }, [anchorFor, anchorRef]);

  const divider = (
    <View
      style={[
        isVertical ? styles.horizontalLineDivider : styles.verticalLineDivider,
        { backgroundColor: theme.colors.divider },
      ]}
    />
  );

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={handleContainerLayout}>
      <Animated.View pointerEvents="box-none" style={[styles.host, containerStyle]}>
        <GestureDetector gesture={dragGesture}>
          <View
            testID="floating-toolbar"
            onLayout={handlePillLayout}
            style={[
              styles.pill,
              isVertical ? styles.pillVertical : styles.pillHorizontal,
              compact && styles.pillCompact,
              {
                backgroundColor: theme.colors.toolbarBackground,
                borderColor: theme.colors.toolbarBorder,
                shadowColor: theme.colors.toolbarShadow,
              },
            ]}
          >
            {TOOL_DESCRIPTORS.map((tool) => {
              const isActive = activeTool === tool.type;
              const tint = tool.supportsColor
                ? inkDisplayColor(toolColors[tool.type], resolveInkDisplayAppearance(theme.isDark ? 'dark' : 'light'))
                : undefined;
              return (
                <View
                  key={tool.type}
                  onLayout={(e) => {
                    const { x, y, width, height } = e.nativeEvent.layout;
                    registerButtonLayout(tool.type, { offsetX: x, offsetY: y, width, height });
                  }}
                >
                  <ToolButton
                    descriptor={tool}
                    active={isActive}
                    color={tint}
                    compact={compact}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      onToolPress(tool, isActive, anchorFor(tool.type));
                    }}
                    onLongPress={() => {
                      if (!tool.supportsColor && !tool.supportsWidth) return;
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      onToolLongPress(tool, anchorFor(tool.type));
                    }}
                  />
                </View>
              );
            })}

            {divider}
            <PresetStrip
              presets={presets}
              slots={presetSlots}
              activeId={activePresetId}
              compact={compact}
              onSelect={onSelectPreset}
              onLongPress={onPresetLongPress}
              onOpenMenu={onOpenPresetMenu}
            />
            {divider}

            <RecordButton scope={voiceScope} compact={compact} />
            <SmallIconButton
              iconName="hand-left-outline"
              active={fingerDrawingEnabled}
              compact={compact}
              accessibilityLabel={
                fingerDrawingEnabled ? t.editor.disableFingerDrawing : t.editor.enableFingerDrawing
              }
              onPress={onToggleFingerDrawing}
              theme={theme}
            />
            <SmallIconButton
              iconName="arrow-undo-outline"
              compact={compact}
              accessibilityLabel={t.editor.undo}
              disabled={!historyEnabled}
              onPress={onUndo}
              theme={theme}
            />
            <SmallIconButton
              iconName="arrow-redo-outline"
              compact={compact}
              accessibilityLabel={t.editor.redo}
              disabled={!historyEnabled}
              onPress={onRedo}
              theme={theme}
            />
          </View>
        </GestureDetector>
      </Animated.View>
    </View>
  );
}

function SmallIconButton({
  disabled = false,
  iconName,
  active = false,
  compact = false,
  accessibilityLabel,
  onPress,
  theme,
}: {
  iconName: keyof typeof Ionicons.glyphMap;
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
  accessibilityLabel: string;
  onPress: () => void;
  theme: ReturnType<typeof useTheme>;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => [
        styles.smallButton,
        disabled && { opacity: 0.35 },
        compact && styles.smallButtonCompact,
        {
          backgroundColor: active
            ? theme.colors.accentMuted
            : pressed
              ? theme.colors.surfaceMuted
              : 'transparent',
        },
      ]}
    >
      <Ionicons
        name={iconName}
        size={compact ? 18 : 20}
        color={active ? theme.colors.accent : theme.colors.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
  },
  pill: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: TOOLBAR_PAD,
    paddingVertical: TOOLBAR_PAD,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 12,
    elevation: 8,
  },
  pillCompact: {
    paddingHorizontal: TOOLBAR_PAD_COMPACT,
    paddingVertical: TOOLBAR_PAD_COMPACT,
  },
  pillHorizontal: {
    flexDirection: 'row',
  },
  pillVertical: {
    flexDirection: 'column',
  },
  verticalLineDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
    marginHorizontal: spacing.xs,
  },
  horizontalLineDivider: {
    height: StyleSheet.hairlineWidth,
    width: 24,
    marginVertical: spacing.xs,
  },
  smallButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    margin: 1,
  },
  smallButtonCompact: {
    width: 30,
    height: 30,
  },
});
