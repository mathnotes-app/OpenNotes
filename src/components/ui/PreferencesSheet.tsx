import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Sheet } from './Sheet';
import { useTheme } from '../../hooks/useTheme';
import { t } from '../../i18n';
import { spacing } from '../../theme/spacing';
import { AboutSection } from '../settings/AboutSection';
import { BackupSection } from '../settings/BackupSection';
import { LibrarySettingsSection } from '../settings/LibrarySettingsSection';
import { PagesPaperSection, type NoteLineSpacingControl, type NotePageSizeControl } from '../settings/PagesPaperSection';
import { PencilSection } from '../settings/PencilSection';
import { PortabilitySection } from '../settings/PortabilitySection';
import { WritingSection } from '../settings/WritingSection';

/**
 * App settings, grouped into sections. Each section is its own component in
 * src/components/settings so new settings live beside the ones they relate to.
 */
export function PreferencesSheet({ visible, onClose, noteLineSpacing, notePageSize }: {
  visible: boolean; onClose: () => void;
  /** The open note's line spacing, shown only for lined paper in the editor. */
  noteLineSpacing?: NoteLineSpacingControl;
  notePageSize?: NotePageSizeControl;
}) {
  const theme = useTheme();
  return <Sheet visible={visible} onClose={onClose}>
    <View style={styles.header}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>{t.preferences.title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t.preferences.done} testID="settings-done" hitSlop={10} onPress={onClose}>
        <Text style={[styles.done, { color: theme.colors.accent }]}>{t.preferences.done}</Text>
      </Pressable>
    </View>
    <ScrollView testID="settings-scroll" style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <WritingSection />
      <PencilSection />
      <PagesPaperSection noteLineSpacing={noteLineSpacing} notePageSize={notePageSize} />
      <LibrarySettingsSection />
      <BackupSection visible={visible} />
      <PortabilitySection />
      <AboutSection />
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  content: { paddingBottom: spacing.sm, maxWidth: 640, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 26, fontWeight: '600' },
  done: { fontSize: 17, fontWeight: '600' },
});
