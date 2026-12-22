import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { breadcrumbAncestors } from '../../services/folderTree';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import type { FolderMetadata } from '../../types/note';

/**
 * "Library › School" above a nested folder whose header title is "Math".
 * Shown only from depth 2; every segment navigates. `path` is the open
 * folder's folderPath; null in onNavigate means the library root.
 */
export function FolderBreadcrumbs({ path, onNavigate }: {
  path: FolderMetadata[];
  onNavigate: (folderId: string | null) => void;
}) {
  const theme = useTheme();
  const scroll = useRef<ScrollView>(null);
  const ancestors = breadcrumbAncestors(path);
  // Deep paths overflow; keep the nearest parent in view.
  useEffect(() => {
    scroll.current?.scrollToEnd({ animated: false });
  }, [path]);
  if (!ancestors.length) return null;
  const segments: Array<{ id: string | null; label: string }> = [
    { id: null, label: t.library.backLabel },
    ...ancestors.map((folder) => ({ id: folder.id, label: folder.name })),
  ];
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={t.library.folderPathA11y}
      style={[styles.bar, { borderBottomColor: theme.colors.divider }]}
      contentContainerStyle={styles.content}
    >
      {segments.map((segment, index) => (
        <React.Fragment key={segment.id ?? 'root'}>
          {index > 0 ? (
            <Ionicons name="chevron-forward" size={14} color={theme.colors.textTertiary} style={styles.separator} />
          ) : null}
          <Pressable
            onPress={() => onNavigate(segment.id)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel={segment.label}
            testID={segment.id === null ? 'breadcrumb-root' : `breadcrumb-${segment.id}`}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text numberOfLines={1} style={[typography.footnote, styles.label, { color: theme.colors.accent }]}>
              {segment.label}
            </Text>
          </Pressable>
        </React.Fragment>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  content: { alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  separator: { marginHorizontal: spacing.xs },
  label: { maxWidth: 220 },
  pressed: { opacity: 0.6 },
});
