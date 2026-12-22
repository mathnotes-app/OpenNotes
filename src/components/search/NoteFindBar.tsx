import React from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import type { NoteFind } from '../../hooks/useNoteFind';
import { t } from '../../i18n';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export interface NoteFindBarProps {
  find: NoteFind;
  annotationsHidden: boolean;
}

/** The find bar under the editor header: query, hit count, previous and next. */
export function NoteFindBar({ find, annotationsHidden }: NoteFindBarProps) {
  const theme = useTheme();
  const input = React.useRef<TextInput>(null);
  // On iOS, wait for the new field to be laid out before requesting focus.
  // A library result opens with a query and should leave the keyboard hidden.
  const focusOnLayout = React.useRef(Platform.OS === 'ios' && !find.query);
  const hasHits = find.hits.length > 0;
  const status = !find.query.trim() ? '' : hasHits ? t.search.findCount(find.current + 1, find.hits.length) : t.search.findNone;
  return (
    <View style={[styles.host, { backgroundColor: theme.colors.background, borderBottomColor: theme.colors.divider }]}>
      <View style={styles.row}>
        <View style={[styles.field, { backgroundColor: theme.colors.surfaceMuted }]}>
          <Ionicons name="search" size={16} color={theme.colors.textSecondary} />
          <TextInput
            testID="note-find-field"
            value={find.query}
            onChangeText={find.setQuery}
            onSubmitEditing={find.next}
            placeholder={t.search.findPlaceholder}
            placeholderTextColor={theme.colors.textTertiary}
            accessibilityLabel={t.search.findA11y}
            ref={input}
            autoFocus={Platform.OS !== 'ios' && !find.query}
            onLayout={() => {
              if (!focusOnLayout.current) return;
              focusOnLayout.current = false;
              input.current?.focus();
            }}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            blurOnSubmit={false}
            maxFontSizeMultiplier={1.6}
            style={[typography.body, styles.input, { color: theme.colors.text }]}
          />
          <Text testID="note-find-status" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6}
            style={[typography.footnote, styles.status, { color: theme.colors.textSecondary }]}>{status}</Text>
        </View>
        <Pressable testID="note-find-previous" accessibilityRole="button" accessibilityLabel={t.search.previousMatch}
          accessibilityState={{ disabled: !hasHits }} disabled={!hasHits} onPress={find.previous} hitSlop={6}
          style={({ pressed }) => [styles.button, (pressed || !hasHits) && styles.dimmed]}>
          <Ionicons name="chevron-up" size={22} color={theme.colors.accent} />
        </Pressable>
        <Pressable testID="note-find-next" accessibilityRole="button" accessibilityLabel={t.search.nextMatch}
          accessibilityState={{ disabled: !hasHits }} disabled={!hasHits} onPress={find.next} hitSlop={6}
          style={({ pressed }) => [styles.button, (pressed || !hasHits) && styles.dimmed]}>
          <Ionicons name="chevron-down" size={22} color={theme.colors.accent} />
        </Pressable>
        <Pressable testID="note-find-close" accessibilityRole="button" accessibilityLabel={t.search.closeFind}
          onPress={find.close} hitSlop={6} style={({ pressed }) => [styles.button, pressed && styles.dimmed]}>
          <Ionicons name="close" size={22} color={theme.colors.accent} />
        </Pressable>
      </View>
      {annotationsHidden ? (
        <Text style={[typography.caption, styles.note, { color: theme.colors.textSecondary }]}>
          {t.search.annotationsHiddenFind}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  field: {
    alignItems: 'center', borderRadius: radius.md, flex: 1, flexDirection: 'row', gap: spacing.sm,
    minHeight: 36, paddingHorizontal: spacing.md,
  },
  input: { flex: 1, paddingVertical: spacing.xs },
  status: { fontVariant: ['tabular-nums'] },
  button: { alignItems: 'center', borderRadius: radius.sm, height: 36, justifyContent: 'center', width: 36 },
  dimmed: { opacity: 0.4 },
  note: { paddingTop: spacing.xs, paddingHorizontal: spacing.xs },
});
