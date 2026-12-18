import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { radius, spacing } from '../../theme/spacing';
import { parsePageNumber } from '../../utils/pageNavigation';
import { PageScrubber } from './PageScrubber';

export interface PopoverAnchor { x: number; y: number; width: number; height: number }

const CARD_WIDTH = 340;
const ORIENTATIONS = ['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right'] as const;

/**
 * Jumps to a page by number, by scrubbing, or to the first or last page.
 * `onScrub` previews pages while dragging without closing the popover.
 * Mounted only while open, so each opening starts with an empty entry.
 *
 * The page field is uncontrolled: a controlled `value` lets a stale JS commit
 * overwrite digits typed while the JS thread is busy (a large note loading),
 * so the field would show one page while the user typed another. `draft`
 * mirrors the native text for validation only and is never written back.
 * Validation uses the live `pageCount`, so pages added while open count.
 */
export function GoToPagePopover({ anchor, currentPage, pageCount, onJump, onScrub, onClose }: {
  anchor: PopoverAnchor; currentPage: number; pageCount: number;
  onJump: (pageIndex: number) => void; onScrub: (pageIndex: number) => void; onClose: () => void;
}) {
  const theme = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const [draft, setDraft] = useState('');

  const target = parsePageNumber(draft, pageCount);
  const cardWidth = Math.min(CARD_WIDTH, screenWidth - spacing.lg * 2);
  const left = Math.max(spacing.lg, Math.min(screenWidth - cardWidth - spacing.lg, anchor.x + anchor.width / 2 - cardWidth / 2));
  const jump = (pageIndex: number) => { onClose(); onJump(pageIndex); };
  const submitText = (text: string) => {
    const page = parsePageNumber(text, pageCount);
    if (page !== null) jump(page);
  };
  const atFirst = currentPage <= 0;
  const atLast = currentPage >= pageCount - 1;

  return <Modal visible transparent animationType="none" statusBarTranslucent supportedOrientations={[...ORIENTATIONS]}
    onRequestClose={onClose}>
    <Pressable testID="go-to-page-backdrop" accessibilityLabel={t.pageNav.close} style={StyleSheet.absoluteFill} onPress={onClose} />
    <View testID="go-to-page-popover" accessibilityViewIsModal style={[styles.card, {
      top: anchor.y + anchor.height + spacing.sm, left, width: cardWidth,
      backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.divider, shadowColor: theme.colors.toolbarShadow,
    }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>{t.pageNav.goToPage}</Text>
      <View style={styles.entryRow}>
        <TextInput testID="go-to-page-input" accessibilityLabel={t.pageNav.pageNumber}
          onChangeText={setDraft} keyboardType="number-pad" returnKeyType="go" submitBehavior="submit"
          placeholder={`${currentPage + 1}`} placeholderTextColor={theme.colors.textTertiary}
          maxLength={String(pageCount).length} onSubmitEditing={event => submitText(event.nativeEvent.text)} autoFocus={false}
          style={[styles.input, { color: theme.colors.text, borderColor: theme.colors.divider, backgroundColor: theme.colors.surface }]} />
        <Text style={[styles.of, { color: theme.colors.textSecondary }]}>{t.pageNav.ofCount(pageCount)}</Text>
        <Pressable testID="go-to-page-submit" accessibilityRole="button" accessibilityLabel={t.pageNav.go}
          accessibilityState={{ disabled: target === null }} disabled={target === null} onPress={() => submitText(draft)}
          style={({ pressed }) => [styles.go, { backgroundColor: theme.colors.accent, opacity: target === null ? 0.4 : pressed ? 0.7 : 1 }]}>
          <Text style={styles.goText}>{t.pageNav.go}</Text>
        </Pressable>
      </View>
      {draft !== '' && target === null
        ? <Text style={[styles.hint, { color: theme.colors.destructive }]}>{t.pageNav.outOfRange(pageCount)}</Text>
        : null}
      <PageScrubber currentPage={currentPage} pageCount={pageCount} onScrub={onScrub} onCommit={onJump} />
      <View style={styles.ends}>
        <EndButton testID="go-to-first-page" icon="play-skip-back" label={t.pageNav.firstPage} disabled={atFirst} onPress={() => jump(0)} />
        <EndButton testID="go-to-last-page" icon="play-skip-forward" label={t.pageNav.lastPage} disabled={atLast}
          onPress={() => jump(pageCount - 1)} trailing />
      </View>
    </View>
  </Modal>;
}

function EndButton({ testID, icon, label, disabled, onPress, trailing }: {
  testID: string; icon: React.ComponentProps<typeof Ionicons>['name']; label: string;
  disabled: boolean; onPress: () => void; trailing?: boolean;
}) {
  const theme = useTheme();
  const iconView = <Ionicons name={icon} size={16} color={theme.colors.accent} />;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.end, { backgroundColor: theme.colors.surfaceMuted, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}>
    {trailing ? null : iconView}
    <Text style={[styles.endText, { color: theme.colors.accent }]}>{label}</Text>
    {trailing ? iconView : null}
  </Pressable>;
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg,
    shadowOffset: { width: 0, height: 8 }, shadowOpacity: 1, shadowRadius: 24, elevation: 16,
  },
  title: { fontSize: 17, fontWeight: '600' },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  input: { width: 72, height: 40, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, textAlign: 'center', fontSize: 17 },
  of: { flex: 1, fontSize: 15 },
  go: { height: 40, minWidth: 64, paddingHorizontal: spacing.lg, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  goText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  hint: { fontSize: 13, marginTop: spacing.xs },
  ends: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  end: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, height: 38, borderRadius: radius.md },
  endText: { fontSize: 14, fontWeight: '600' },
});
