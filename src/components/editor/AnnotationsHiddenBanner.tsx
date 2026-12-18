import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { setAnnotationsHidden } from '../../notebookTools/annotationVisibility';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';

/**
 * Shown over the page while a PDF notebook's annotations are hidden. Drawing
 * is off in this state, so the way back has to be obvious and one tap away.
 */
export function AnnotationsHiddenBanner({ noteId }: { noteId: string }) {
  const theme = useTheme();
  return (
    <View pointerEvents="box-none" style={styles.host}>
      <Pressable
        testID="annotations-hidden-banner"
        accessibilityRole="button"
        accessibilityLabel={t.annotations.hiddenA11y}
        onPress={() => setAnnotationsHidden(noteId, false)}
        style={({ pressed }) => [
          styles.pill,
          {
            backgroundColor: theme.colors.surfaceElevated,
            borderColor: theme.colors.divider,
            shadowColor: theme.colors.cardShadow,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Ionicons name="eye-off-outline" size={18} color={theme.colors.textSecondary} />
        <Text style={[typography.callout, { color: theme.colors.text }]}>{t.annotations.hiddenBanner}</Text>
        <Text style={[typography.callout, styles.action, { color: theme.colors.accent }]}>{t.annotations.showAgain}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', top: spacing.md, left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 3,
  },
  action: { fontWeight: '600' },
});
