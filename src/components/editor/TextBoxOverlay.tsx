import { useNotebookOptions } from '../../notebookTools/preferences';
import { resolveInkDisplayAppearance, inkDisplayColor } from '@mathnotes/mobile-ink';
import {useNativeCallback} from '../../hooks/native-callback';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Gesture,
  GestureDetector,
  PointerType,
} from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import type { InkTextBox } from '@mathnotes/mobile-ink';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

const MIN_WIDTH = 200;
const MIN_HEIGHT = 100;
const MAX_WIDTH = 2000;
const MAX_HEIGHT = 2000;
const HANDLE_SIZE = 28;
const HANDLE_OFFSET = -HANDLE_SIZE / 2;

type ResizeHandle =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'right'
  | 'bottom-right'
  | 'bottom'
  | 'bottom-left'
  | 'left';

export interface TextBoxOverlayProps {
  renderText?: boolean;
  textBox: InkTextBox;
  pageScale: number;
  gestureScale?: SharedValue<number>;
  screenLeft: number;
  screenTop: number;
  pageWidth: number;
  pageHeight: number;
  isEditing: boolean;
  isSelected: boolean;
  onStartEdit: () => void;
  onSelect: () => void;
  onCommit: (next: Partial<InkTextBox>) => void;
  onRemove: () => void;
}

function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

function resizeFromHandle(
  handle: ResizeHandle,
  baseX: number,
  baseY: number,
  baseWidth: number,
  baseHeight: number,
  dx: number,
  dy: number,
  pageWidth: number,
  pageHeight: number,
) {
  'worklet';
  let nextX = baseX;
  let nextY = baseY;
  let nextWidth = baseWidth;
  let nextHeight = baseHeight;

  if (handle.includes('left')) {
    const widthDelta = clamp(dx, baseWidth - MAX_WIDTH, baseWidth - MIN_WIDTH);
    nextWidth = baseWidth - widthDelta;
    nextX = baseX + widthDelta;
  }
  if (handle.includes('right')) {
    nextWidth = clamp(baseWidth + dx, MIN_WIDTH, MAX_WIDTH);
  }
  if (handle.includes('top')) {
    const heightDelta = clamp(dy, baseHeight - MAX_HEIGHT, baseHeight - MIN_HEIGHT);
    nextHeight = baseHeight - heightDelta;
    nextY = baseY + heightDelta;
  }
  if (handle.includes('bottom')) {
    nextHeight = clamp(baseHeight + dy, MIN_HEIGHT, MAX_HEIGHT);
  }

  nextX = clamp(nextX, 0, Math.max(0, pageWidth - nextWidth));
  nextWidth = Math.min(nextWidth, pageWidth - nextX);

  return { x: nextX, y: nextY, width: nextWidth, height: nextHeight };
}

export function TextBoxOverlay({
  renderText = true,
  textBox,
  pageScale,
  gestureScale,
  screenLeft,
  screenTop,
  pageWidth,
  pageHeight,
  isEditing,
  isSelected,
  onStartEdit,
  onSelect,
  onCommit,
  onRemove,
}: TextBoxOverlayProps) {
  const theme = useTheme();
  const inputRef = useRef<TextInput>(null);
  const [localContent, setLocalContent] = useState(textBox.content);
  const wasEditingRef = useRef(false);
  const isSelectedRef = useRef(isSelected);
  const suppressEditUntilRef = useRef(0);
  isSelectedRef.current = isSelected;

  const baseWidth = textBox.width || MIN_WIDTH;
  const baseHeight = textBox.height || MIN_HEIGHT;
  const x = useSharedValue(textBox.x);
  const y = useSharedValue(textBox.y);
  const width = useSharedValue(baseWidth);
  const height = useSharedValue(baseHeight);
  const savedX = useSharedValue(textBox.x);
  const savedY = useSharedValue(textBox.y);
  const savedWidth = useSharedValue(baseWidth);
  const savedHeight = useSharedValue(baseHeight);
  const isDragging = useSharedValue(false);
  const isResizing = useSharedValue(false);

  useEffect(() => {
    const enteredEditing = isEditing && !wasEditingRef.current;
    if (enteredEditing || !isEditing) {
      setLocalContent(textBox.content);
    }
    wasEditingRef.current = isEditing;
  }, [isEditing, textBox.content]);

  useEffect(() => {
    if (isEditing) {
      const t = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(t);
    }
  }, [isEditing]);

  useEffect(() => {
    x.value = textBox.x;
    y.value = textBox.y;
    width.value = baseWidth;
    height.value = baseHeight;
    savedX.value = textBox.x;
    savedY.value = textBox.y;
    savedWidth.value = baseWidth;
    savedHeight.value = baseHeight;
  }, [
    baseHeight,
    baseWidth,
    height,
    savedHeight,
    savedWidth,
    savedX,
    savedY,
    textBox.x,
    textBox.y,
    width,
    x,
    y,
  ]);

  const commitLayout = useNativeCallback(
    (nextX: number, nextY: number, nextWidth: number, nextHeight: number) => {
      onCommit({
        x: nextX,
        y: nextY,
        width: nextWidth,
        height: nextHeight,
      });
    },
  );

  const selectFromFinger = useNativeCallback(() => {
    if (!isSelectedRef.current) {
      suppressEditUntilRef.current = Date.now() + 250;
    }
    onSelect();
  });

  const handleFingerPointerDown = useCallback((event: any) => {
    const pointerType = event.nativeEvent.pointerType;
    if (isEditing || pointerType === 'pen' || pointerType === 'stylus') return;
    event.stopPropagation();
    selectFromFinger();
  }, [isEditing, selectFromFinger]);

  const handleTap = useNativeCallback(() => {
    if (isSelectedRef.current) {
      if (Date.now() < suppressEditUntilRef.current) return;
      onStartEdit();
    } else {
      suppressEditUntilRef.current = Date.now() + 250;
      onSelect();
    }
  });

  const handleContentChange = useCallback(
    (content: string) => {
      setLocalContent(content);
      onCommit({ content, isEditing: true });
    },
    [onCommit],
  );

  const dragOriginX = useSharedValue(0);
  const dragOriginY = useSharedValue(0);
  const dragGesture = Gesture.Pan().maxPointers(1)
    .enabled(isSelected && !isEditing)
    .manualActivation(true)
    .minDistance(2)
    .onTouchesDown((event, stateManager) => {
      'worklet';
      if (event.pointerType === PointerType.STYLUS || event.numberOfTouches > 1) {
        stateManager.fail();
        return;
      }
      const touch = event.allTouches[0];
      if (touch) {dragOriginX.value = touch.absoluteX; dragOriginY.value = touch.absoluteY;}
      isDragging.value = false;
      runOnJS(selectFromFinger)();
    })
    .onTouchesMove((_event, stateManager) => {
      'worklet';
      stateManager.activate();
    })
    .onStart(() => {
      'worklet';
      runOnJS(selectFromFinger)();
      isDragging.value = true;
      savedX.value = x.value;
      savedY.value = y.value;
    })
    .onUpdate((evt) => {
      'worklet';
      x.value = clamp(
        savedX.value + (evt.absoluteX - dragOriginX.value) / (gestureScale?.value ?? pageScale),
        0,
        Math.max(0, pageWidth - width.value),
      );
      // The owner page remains stable when an asset crosses a page boundary.
      y.value = savedY.value + (evt.absoluteY - dragOriginY.value) / (gestureScale?.value ?? pageScale);
    })
    .onEnd((_event, success) => {
      'worklet';
      if (success && isDragging.value) {runOnJS(commitLayout)(x.value, y.value, width.value, height.value);}
    })
    .onFinalize((_event, success) => {
      'worklet';
      if (!success && isDragging.value) {x.value = savedX.value; y.value = savedY.value;}
      isDragging.value = false;
    });

  const tapGesture = Gesture.Tap()
    .enabled(!isEditing)
    .maxDistance(18)
    .maxDuration(450)
    .onTouchesDown((event, stateManager) => {
      'worklet';
      if (event.pointerType === PointerType.STYLUS || event.numberOfTouches > 1) {
        stateManager.fail();
      }
    })
    .onEnd((_evt, success) => {
      'worklet';
      if (success) runOnJS(handleTap)();
    });

  const resizeOriginX = useSharedValue(0);
  const resizeOriginY = useSharedValue(0);
  const createResizeGesture = (handle: ResizeHandle) =>
    Gesture.Pan().maxPointers(1)
      .enabled(isSelected && !isEditing)
      .manualActivation(true)
      .onTouchesDown((event, stateManager) => {
        'worklet';
        if (event.pointerType === PointerType.STYLUS || event.numberOfTouches > 1) {
          stateManager.fail();
          return;
        }
        const touch = event.allTouches[0];
        if (touch) {resizeOriginX.value = touch.absoluteX; resizeOriginY.value = touch.absoluteY;}
        stateManager.activate();
      })
      .onStart(() => {
        'worklet';
        isResizing.value = true;
        savedX.value = x.value;
        savedY.value = y.value;
        savedWidth.value = width.value;
        savedHeight.value = height.value;
      })
      .onUpdate((evt) => {
        'worklet';
        const next = resizeFromHandle(
          handle,
          savedX.value,
          savedY.value,
          savedWidth.value,
          savedHeight.value,
          (evt.absoluteX - resizeOriginX.value) / (gestureScale?.value ?? pageScale),
          (evt.absoluteY - resizeOriginY.value) / (gestureScale?.value ?? pageScale),
          pageWidth,
          pageHeight,
        );
        x.value = next.x;
        y.value = next.y;
        width.value = next.width;
        height.value = next.height;
      })
      .onEnd((_event, success) => {
        'worklet';
        isResizing.value = false;
        if (success) runOnJS(commitLayout)(x.value, y.value, width.value, height.value);
        else { x.value = savedX.value; y.value = savedY.value; width.value = savedWidth.value; height.value = savedHeight.value; }
      });

  const animatedStyle = useAnimatedStyle(() => ({
    left: screenLeft,
    top: screenTop,
    // OverlayLayer is rendered inside InfiniteInkCanvas's transformed viewport.
    // Positions and dimensions here must remain in page units; pageScale is only
    // used above to translate screen-space gesture deltas back to page units.
    width: width.value,
    height: height.value,
    transform: [
      { translateX: x.value },
      { translateY: y.value },
    ],
  }));

  const fontSize = textBox.fontSize ?? 18;
  const { darkPaper } = useNotebookOptions(theme.isDark);
  const color = inkDisplayColor(textBox.color || '#000000', resolveInkDisplayAppearance(darkPaper ? 'dark' : 'light'));
  const showChrome = isSelected || isEditing;

  return (
    <GestureDetector gesture={Gesture.Simultaneous(tapGesture, dragGesture)}>
      <Animated.View
        testID={`text-box-${textBox.id}`}
        accessible={!renderText && !showChrome}
        accessibilityRole={!renderText && !showChrome ? 'text' : undefined}
        accessibilityLabel={!renderText && !showChrome ? textBox.content : undefined}
        collapsable={false}
        onPointerDown={handleFingerPointerDown}
        pointerEvents="auto"
        style={[
          styles.host,
          animatedStyle,
          {
            borderColor: showChrome ? theme.colors.accent : 'transparent',
            borderWidth: showChrome ? 2 : 0,
            backgroundColor: 'transparent',
          },
        ]}
      >
        <View style={styles.touchArea}>
          {isEditing ? (
            <TextInput
              ref={inputRef}
              value={localContent}
              onChangeText={handleContentChange}
              multiline
              // Keep the insertion point reachable when the text is longer
              // than the box, particularly while the software keyboard is up.
              scrollEnabled
              style={[
                styles.input,
                {
                  color,
                  fontSize,
                  lineHeight: fontSize * 1.25,
                  borderColor: theme.colors.divider,
                  backgroundColor: 'transparent',
                },
              ]}
              placeholder={t.editor.typePlaceholder}
              placeholderTextColor={theme.colors.textTertiary}
              autoCapitalize="sentences"
              textAlignVertical="top"
              onBlur={() => {
                if (!localContent.trim()) {
                  onRemove();
                } else {
                  onCommit({ content: localContent, isEditing: false });
                }
              }}
            />
          ) : renderText ? (
            <View pointerEvents="none" style={styles.contentLayer}>
              <Text
                selectable={false}
                style={{
                  color,
                  fontSize,
                  lineHeight: fontSize * 1.25,
                  fontFamily: Platform.OS === 'ios' ? 'System' : 'sans-serif',
                }}
              >
                {textBox.content || t.editor.tapToAddText}
              </Text>
            </View>
          ) : null}
        </View>

        {showChrome ? (
          <>
            <View style={styles.actionBar}>
              <Pressable
                onPress={onRemove}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.actionButton,
                  pressed && { backgroundColor: theme.colors.surfaceMuted },
                ]}
              >
                <Ionicons name="trash-outline" size={18} color={theme.colors.destructive} />
              </Pressable>
            </View>
            {RESIZE_HANDLES.map((handle) => (
              <ResizeHandleView
                key={handle}
                position={handle}
                gesture={createResizeGesture(handle)}
                accent={theme.colors.accent}
              />
            ))}
          </>
        ) : null}
      </Animated.View>
    </GestureDetector>
  );
}

const RESIZE_HANDLES: ResizeHandle[] = [
  'top-left',
  'top',
  'top-right',
  'right',
  'bottom-right',
  'bottom',
  'bottom-left',
  'left',
];

function ResizeHandleView({
  position,
  gesture,
  accent,
}: {
  position: ResizeHandle;
  gesture: ReturnType<typeof Gesture.Pan>;
  accent: string;
}) {
  const isCorner = position.includes('-');
  return (
    <GestureDetector gesture={gesture}>
      <View testID={`text-box-resize-${position}`} collapsable={false} style={[styles.handleTouchArea, handlePosition(position)]}>
        <View
          style={[
            isCorner ? styles.cornerHandle : styles.edgeHandle,
            { borderColor: accent },
          ]}
        />
      </View>
    </GestureDetector>
  );
}

function handlePosition(position: ResizeHandle): ViewStyle {
  switch (position) {
    case 'top-left':
      return { top: HANDLE_OFFSET, left: HANDLE_OFFSET };
    case 'top':
      return { top: HANDLE_OFFSET, left: '50%', marginLeft: HANDLE_OFFSET };
    case 'top-right':
      return { top: HANDLE_OFFSET, right: HANDLE_OFFSET };
    case 'right':
      return { top: '50%', marginTop: HANDLE_OFFSET, right: HANDLE_OFFSET };
    case 'bottom-right':
      return { bottom: HANDLE_OFFSET, right: HANDLE_OFFSET };
    case 'bottom':
      return { bottom: HANDLE_OFFSET, left: '50%', marginLeft: HANDLE_OFFSET };
    case 'bottom-left':
      return { bottom: HANDLE_OFFSET, left: HANDLE_OFFSET };
    case 'left':
      return { top: '50%', marginTop: HANDLE_OFFSET, left: HANDLE_OFFSET };
  }
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    borderRadius: 8,
    padding: 8,
    overflow: 'visible',
  },
  touchArea: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  contentLayer: {
    flex: 1,
    overflow: 'hidden',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 4,
    padding: 8,
    margin: 0,
  },
  actionBar: {
    position: 'absolute',
    top: -48,
    left: '50%',
    transform: [{ translateX: -14 }],
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  actionButton: {
    width: 28,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleTouchArea: {
    position: 'absolute',
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  cornerHandle: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    backgroundColor: '#FFFFFF',
  },
  edgeHandle: {
    width: 12,
    height: 12,
    borderRadius: 3,
    borderWidth: 2,
    backgroundColor: '#FFFFFF',
  },
});
