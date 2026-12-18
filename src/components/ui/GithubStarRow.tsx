import React, { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { spacing } from '../../theme/spacing';
import { OPEN_NOTES_LINKS, openExternalLink } from '../../services/externalLinks';
import { markGithubStarDone } from '../../services/githubStarService';

/** Permanent Settings entry; self-contained so it can move between sections. */
export function GithubStarRow() {
  const theme = useTheme();
  const openingRef = useRef(false);

  const open = useCallback(async () => {
    if (openingRef.current) return;
    openingRef.current = true;
    try {
      // openExternalLink alerts on failure; only a successful open counts as starred.
      if (!(await openExternalLink(OPEN_NOTES_LINKS.github, 'GithubStarRow'))) return;
      await markGithubStarDone();
    } catch (error) {
      if (__DEV__) console.warn('[GithubStarRow] could not save response', error);
    } finally {
      openingRef.current = false;
    }
  }, []);

  return (
    <Pressable testID="settings-github-star" accessibilityRole="link" accessibilityLabel={t.githubStar.settingsRow}
      onPress={() => void open()}
      style={({ pressed }) => [styles.row, { borderTopColor: theme.colors.divider }, pressed && styles.pressed]}>
      <Ionicons name="logo-github" size={22} color={theme.colors.text} />
      <View style={styles.copy}>
        <Text style={[styles.label, { color: theme.colors.text }]}>{t.githubStar.settingsRow}</Text>
      </View>
      <Ionicons name="open-outline" size={18} color={theme.colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, marginTop: spacing.lg, paddingTop: spacing.lg, minHeight: 44 },
  copy: { flex: 1 },
  label: { fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.62 },
});
