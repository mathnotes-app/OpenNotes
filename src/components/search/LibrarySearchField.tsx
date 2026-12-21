import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

export interface LibrarySearchFieldProps {
  value: string;
  onChange: (value: string) => void;
}

/** The library's search field: titles, typed text, PDF text and handwriting. */
export function LibrarySearchField({ value, onChange }: LibrarySearchFieldProps) {
  const theme = useTheme();
  return (
    <View style={[styles.host, { backgroundColor: theme.colors.background }]}>
      <View style={[styles.field, { backgroundColor: theme.colors.surfaceMuted }]}>
        <Ionicons name="search" size={17} color={theme.colors.textSecondary} />
        <TextInput
          testID="library-search-field"
          value={value}
          onChangeText={onChange}
          placeholder={t.search.libraryPlaceholder}
          placeholderTextColor={theme.colors.textTertiary}
          accessibilityLabel={t.search.libraryA11y}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="never"
          maxFontSizeMultiplier={1.6}
          style={[typography.body, styles.input, { color: theme.colors.text }]}
        />
        {value ? (
          <Pressable testID="library-search-clear" accessibilityRole="button" accessibilityLabel={t.search.clearA11y}
            onPress={() => onChange('')} hitSlop={10} style={({ pressed }) => pressed && styles.pressed}>
            <Ionicons name="close-circle" size={18} color={theme.colors.textTertiary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  field: {
    alignItems: 'center',
    borderRadius: radius.md,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 38,
    paddingHorizontal: spacing.md,
  },
  input: { flex: 1, paddingVertical: spacing.sm },
  pressed: { opacity: 0.5 },
});
