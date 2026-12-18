import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';

/**
 * A local-only request to star the repository. Nothing is unlocked or
 * withheld either way. Eligibility lives in useGithubStarPrompt.
 */
export function GithubStarCard({ onStar, onAlreadyStarred, onNotNow }: {
  onStar: () => void;
  onAlreadyStarred: () => void;
  onNotNow: () => void;
}) {
  const theme = useTheme();
  const linkColor = theme.isDark ? '#72B8FF' : '#005AB9';

  return (
    <View testID="github-star-card"
      style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.divider }]}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.colors.surfaceMuted }]}>
          <Ionicons name="logo-github" size={26} color={theme.colors.text} />
        </View>
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>
            {t.githubStar.title}
          </Text>
          <Text style={[styles.body, { color: theme.colors.textSecondary }]}>{t.githubStar.body}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Pressable testID="github-star-open" accessibilityRole="link" accessibilityLabel={t.githubStar.star}
          onPress={onStar}
          style={({ pressed }) => [styles.primary, { backgroundColor: theme.colors.accent }, pressed && styles.pressed]}>
          <Ionicons name="star" size={14} color="#FFFFFF" />
          <Text maxFontSizeMultiplier={1.6} style={styles.primaryText}>{t.githubStar.star}</Text>
        </Pressable>
        <Pressable testID="github-star-already" accessibilityRole="button" onPress={onAlreadyStarred}
          style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
          <Text maxFontSizeMultiplier={1.6} style={[styles.secondaryText, { color: linkColor }]}>
            {t.githubStar.alreadyStarred}
          </Text>
        </Pressable>
        <Pressable testID="github-star-not-now" accessibilityRole="button" onPress={onNotNow}
          style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
          <Text maxFontSizeMultiplier={1.6} style={[styles.secondaryText, { color: theme.colors.textSecondary }]}>
            {t.common.notNow}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, marginHorizontal: 12, marginTop: 8, borderRadius: 12, padding: 12 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  icon: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, maxWidth: 640 },
  title: { fontSize: 15, fontWeight: '600' },
  body: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, marginTop: 10, marginLeft: 54 },
  primary: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderRadius: 18 },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  secondary: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 10 },
  secondaryText: { fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.65 },
});
