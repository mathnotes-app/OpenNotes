import React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { PaperThumbnail } from '../ui/PaperThumbnail';
import { useTheme } from '../../hooks/useTheme';
import { radius, spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import type { BackgroundType, LineSpacing, PagePaperType } from '../../types/note';
import { PAGE_PAPER_TYPES } from '../../utils/paperSpacing';
import { t } from '../../i18n';

export interface AddPageSheetProps {
  visible: boolean;
  /** Paper a plain tap on Add page would use; marked as the current choice. */
  current: BackgroundType;
  lineSpacing?: LineSpacing;
  onPick: (type: PagePaperType) => void;
  onClose: () => void;
}

/** One tap adds a page on the chosen paper. */
export function AddPageSheet({ visible, current, lineSpacing, onPick, onClose }: AddPageSheetProps) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const cellWidth = Math.max(92, Math.min(112, Math.floor((width - spacing.lg * 2 - spacing.sm * 2) / 3)));
  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text accessibilityRole="header" style={[typography.title, styles.title, { color: theme.colors.text }]}>{t.editor.addPage}</Text>
      <View style={styles.grid}>
        {PAGE_PAPER_TYPES.map(type => {
          const selected = type === current;
          return (
            <Pressable key={type} testID={`add-page-${type}`} accessibilityRole="button"
              accessibilityLabel={t.library.backgrounds[type]} accessibilityState={{ selected }}
              onPress={() => { onClose(); onPick(type); }}
              style={({ pressed }) => [styles.cell, {
                width: cellWidth,
                backgroundColor: pressed ? theme.colors.accentMuted : theme.colors.surface,
                borderColor: pressed || selected ? theme.colors.accent : theme.colors.divider,
              }]}>
              <PaperThumbnail type={type} lineSpacing={lineSpacing} />
              <Text style={[typography.callout, styles.label, { color: theme.colors.text }]} numberOfLines={1}
                adjustsFontSizeToFit minimumFontScale={0.75}>{t.library.backgrounds[type]}</Text>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { marginBottom: spacing.md, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, alignSelf: 'center' },
  cell: {
    height: 122, borderRadius: radius.md, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xs,
  },
  label: { marginTop: spacing.xs, fontWeight: '600', textAlign: 'center' },
});
