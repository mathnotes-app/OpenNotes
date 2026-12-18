import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import type { FolderMetadata } from '../../types/note';

/**
 * "Library › Parent › Current" trail. Every segment except the current folder
 * navigates; null means the library root.
 */
export function FolderBreadcrumbs({ path, onNavigate }: {
  path: FolderMetadata[];
  onNavigate: (folderId: string | null) => void;
}) {
  const theme = useTheme();
  const scroll = useRef<ScrollView>(null);
  // Deep paths overflow; keep the current folder in view.
  useEffect(() => {
    scroll.current?.scrollToEnd({ animated: false });
  }, [path]);
  const segments: Array<{ id: string | null; label: string }> = [
    { id: null, label: t.library.backLabel },
    ...path.map((folder) => ({ id: folder.id, label: folder.name })),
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
      {segments.map((segment, index) => {
        const current = index === segments.length - 1;
        return (
          <React.Fragment key={segment.id ?? 'root'}>
            {index > 0 ? (
              <Ionicons name="chevron-forward" size={14} color={theme.colors.textTertiary} style={styles.separator} />
            ) : null}
            <Pressable
              disabled={current}
              onPress={() => onNavigate(segment.id)}
              hitSlop={8}
              accessibilityRole={current ? 'text' : 'link'}
              accessibilityLabel={segment.label}
              testID={segment.id === null ? 'breadcrumb-root' : `breadcrumb-${segment.id}`}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Text
                numberOfLines={1}
                style={[
                  typography.footnote,
                  styles.label,
                  { color: current ? theme.colors.text : theme.colors.accent, fontWeight: current ? '600' : '400' },
                ]}
              >
                {segment.label}
              </Text>
            </Pressable>
          </React.Fragment>
        );
      })}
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
