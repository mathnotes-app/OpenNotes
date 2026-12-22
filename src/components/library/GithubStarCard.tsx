import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

/**
 * A local-only request to star the repository, made once per install. Nothing
 * is unlocked or withheld either way. Eligibility lives in useLibraryPromo.
 */
export function GithubStarCard({ onStar, onDismiss }: { onStar: () => void; onDismiss: () => void }) {
  const theme = useTheme();

  return (
    <View testID="github-star-card"
      style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.divider }]}>
      <View style={[styles.icon, { backgroundColor: theme.colors.surfaceMuted }]}>
        <Ionicons name="logo-github" size={26} color={theme.colors.text} />
      </View>
      <View style={styles.copy}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>
          {t.githubStar.title}
        </Text>
        <Text style={[styles.body, { color: theme.colors.textSecondary }]}>{t.githubStar.body}</Text>
        <Pressable testID="github-star-open" accessibilityRole="link" accessibilityLabel={t.githubStar.star}
          onPress={onStar}
          style={({ pressed }) => [styles.primary, { backgroundColor: theme.colors.accent }, pressed && styles.pressed]}>
          <Ionicons name="star" size={14} color="#FFFFFF" />
          <Text maxFontSizeMultiplier={1.6} style={styles.primaryText}>{t.githubStar.star}</Text>
        </Pressable>
      </View>
      <Pressable testID="github-star-dismiss" accessibilityRole="button" accessibilityLabel={t.githubStar.dismiss}
        onPress={onDismiss} hitSlop={6} style={({ pressed }) => [styles.dismiss, pressed && styles.pressed]}>
        <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 12, marginTop: 8, borderRadius: 12, paddingVertical: 12, paddingLeft: 12,
  },
  icon: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, maxWidth: 640, alignItems: 'flex-start' },
  title: { fontSize: 15, fontWeight: '600' },
  body: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  primary: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18, marginTop: 10,
  },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  dismiss: { paddingHorizontal: 12, paddingBottom: 12, marginTop: -4 },
  pressed: { opacity: 0.65 },
});
