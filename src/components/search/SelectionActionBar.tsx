import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import type { ViewportTransformStore } from '../../hooks/useViewportTransform';
import type { SelectionCopyOutcome } from '../../hooks/useSelectionCopy';
import { t } from '../../i18n';
import { actionBarPosition, pageRectToScreen, type DocumentLayout, type PageSelection } from '../../search/screenGeometry';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export interface SelectionActionBarProps {
  selection: PageSelection;
  store: ViewportTransformStore;
  layout: DocumentLayout;
  onCopy: () => Promise<SelectionCopyOutcome>;
  onCopyText: (selection: PageSelection) => Promise<SelectionCopyOutcome>;
  onPaste: () => void;
  onDelete: () => void;
}

const BUTTON = 44;
const BAR_HEIGHT = 44;
const MESSAGE_MS = 2500;

type Busy = 'copy' | 'text' | null;

/**
 * The lasso selection's actions, drawn by the app (localized, accessible and
 * the same on both platforms) above the selection.
 */
export function SelectionActionBar(props: SelectionActionBarProps) {
  const { selection, store, layout } = props;
  const theme = useTheme();
  const transform = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [busy, setBusy] = useState<Busy>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [barWidth, setBarWidth] = useState(BUTTON * 4);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (messageTimer.current) clearTimeout(messageTimer.current);
  }, []);
  // A new selection starts without the previous result message.
  useEffect(() => setMessage(null), [selection]);

  if (!transform) return null;
  const rect = pageRectToScreen(selection.bounds, selection.pageIndex, layout, transform);
  const position = actionBarPosition(rect, { width: barWidth, height: BAR_HEIGHT },
    { width: transform.containerWidth, height: transform.containerHeight });
  if (!position) return null;

  const show = (text: string) => {
    setMessage(text);
    AccessibilityInfo.announceForAccessibility(text);
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(null), MESSAGE_MS);
  };
  const run = (kind: Exclude<Busy, null>, action: () => Promise<SelectionCopyOutcome>, copied: string) => {
    if (busy) return;
    setBusy(kind);
    action().then(outcome => {
      if (outcome === 'copied') show(copied);
      else if (outcome === 'noText') show(t.search.noTextFound);
      // The selection was gone by the time it was rendered.
      else show(t.search.copyFailed);
    }).catch((error: unknown) => {
      // Only the error message is logged, never selection content.
      console.warn('[selection] copy failed:', error instanceof Error ? error.message : String(error));
      show(t.search.copyFailed);
    }).finally(() => setBusy(null));
  };

  const button = (key: string, icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void,
    color = theme.colors.text, spinning = false) => (
    <Pressable key={key} testID={`selection-${key}`} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ busy: spinning }} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      {spinning ? <ActivityIndicator size="small" color={theme.colors.accent} />
        : <Ionicons name={icon} size={20} color={color} />}
    </Pressable>
  );

  return (
    <View
      testID="selection-action-bar"
      accessibilityLabel={t.search.selectionActionsA11y}
      onLayout={event => setBarWidth(event.nativeEvent.layout.width)}
      style={[styles.bar, {
        left: position.left,
        top: position.top,
        backgroundColor: theme.colors.toolbarBackground,
        borderColor: theme.colors.toolbarBorder,
        shadowColor: theme.colors.toolbarShadow,
      }]}
    >
      {message ? (
        <Text style={[typography.subhead, styles.message, { color: theme.colors.text }]} numberOfLines={1}>{message}</Text>
      ) : (
        <>
          {button('copy', 'copy-outline', t.search.copy, () => run('copy', props.onCopy, t.search.copiedImage),
            undefined, busy === 'copy')}
          {button('copy-text', 'text-outline', t.search.copyText, () => run('text', () => props.onCopyText(selection), t.search.copiedText),
            undefined, busy === 'text')}
          {button('paste', 'clipboard-outline', t.search.paste, props.onPaste)}
          {button('delete', 'trash-outline', t.search.delete, props.onDelete, theme.colors.destructive)}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 6,
    flexDirection: 'row',
    height: BAR_HEIGHT,
    paddingHorizontal: spacing.xs,
    position: 'absolute',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 10,
    zIndex: 20,
  },
  button: { alignItems: 'center', height: BUTTON, justifyContent: 'center', width: BUTTON },
  message: { paddingHorizontal: spacing.md },
  pressed: { opacity: 0.5 },
});
