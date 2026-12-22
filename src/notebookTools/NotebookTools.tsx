import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../i18n';
import { useTheme } from '../hooks/useTheme';
import { spacing } from '../theme/spacing';
import { Sheet, useCloseThen } from '../components/ui/Sheet';
import { PreferencesSheet } from '../components/ui/PreferencesSheet';
import { LinkRow, SettingsSection, SwitchRow } from '../components/settings/SettingsRows';
import { PaperColorRow } from '../components/settings/PagesPaperSection';
import { setAnnotationsHidden, useAnnotationsHidden } from './annotationVisibility';
import { RecordingsList, useVoiceNotes } from './VoiceNotes';
import {
  NoteGridSpacingRow,
  NoteLineSpacingRows,
  NotePageSizeRow,
  NoteZoomLockRow,
  type NoteGridSpacingControl,
  type NoteLineSpacingControl,
  type NotePageSizeControl,
  type NoteZoomLockControl,
} from './NoteSettingsRows';

export interface NotebookToolsProps {
  scope: string;
  /** PDF notes can hide their annotations to show the clean page. */
  isPdf: boolean;
  /** Absent for PDF notes, whose pages keep the document's size. */
  pageSize?: NotePageSizeControl;
  /** Present when a page is on lined paper. */
  lineSpacing?: NoteLineSpacingControl;
  /** Present when a page is on grid, dotted or graph paper. */
  gridSpacing?: NoteGridSpacingControl;
  /** Present once the note is open and can be zoomed. */
  zoomLock?: NoteZoomLockControl;
}

/**
 * The note's ••• menu: options for this note, paper color for all notes, the
 * note's recordings, and the way into Settings. Settings opens once this
 * sheet has closed, since iOS presents one sheet at a time.
 */
export function NotebookTools({ scope, isPdf, pageSize, lineSpacing, gridSpacing, zoomLock }: NotebookToolsProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { closeThen, onDismiss } = useCloseThen(close);
  const annotationsHidden = useAnnotationsHidden(scope, isPdf);
  const voice = useVoiceNotes(scope, open);

  return <>
    <Pressable testID="editor-notebook-menu" accessibilityRole="button" accessibilityLabel={t.notebookMenu.open}
      hitSlop={8} onPress={() => setOpen(true)} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Ionicons name="ellipsis-horizontal-circle-outline" size={23} color={theme.colors.accent} />
    </Pressable>
    <Sheet visible={open} onClose={close} onDismiss={onDismiss}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.colors.text }]}>{t.notebookMenu.title}</Text>
        <Pressable testID="notebook-menu-done" accessibilityRole="button" accessibilityLabel={t.preferences.done} hitSlop={10} onPress={close}>
          <Text style={[styles.done, { color: theme.colors.accent }]}>{t.preferences.done}</Text>
        </Pressable>
      </View>
      <ScrollView testID="notebook-menu-scroll" style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SettingsSection title={t.notebookMenu.thisNote} testID="notebook-section-note">
          {isPdf ? <SwitchRow testID="notebook-show-annotations" label={t.annotations.show} detail={t.annotations.detail}
            value={!annotationsHidden} onChange={value => setAnnotationsHidden(scope, !value)} /> : null}
          {pageSize ? <NotePageSizeRow control={pageSize} /> : null}
          {lineSpacing ? <NoteLineSpacingRows control={lineSpacing} /> : null}
          {gridSpacing ? <NoteGridSpacingRow control={gridSpacing} /> : null}
          {zoomLock ? <NoteZoomLockRow control={zoomLock} /> : null}
        </SettingsSection>
        <SettingsSection title={t.notebookMenu.allNotes} testID="notebook-section-all">
          <PaperColorRow testIDPrefix="notebook-paper" />
        </SettingsSection>
        {voice.clips.length ? <SettingsSection title={t.notebookMenu.recordings} testID="notebook-section-recordings">
          <Text style={[styles.note, { color: theme.colors.textSecondary }]}>{t.notebookMenu.recordingsDetail}</Text>
          <RecordingsList voice={voice} />
        </SettingsSection> : null}
        <SettingsSection>
          <LinkRow testID="notebook-open-settings" label={t.notebookMenu.settings} icon="chevron-forward"
            onPress={() => closeThen(() => setSettingsOpen(true))} />
        </SettingsSection>
      </ScrollView>
    </Sheet>
    {/* Mounted only while open: a closed Settings sheet costs nothing on header re-renders. */}
    {settingsOpen ? <PreferencesSheet visible onClose={() => setSettingsOpen(false)} /> : null}
  </>;
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', width: 36, height: 36 },
  pressed: { opacity: 0.5 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 22, fontWeight: '600' },
  done: { fontSize: 17, fontWeight: '600' },
  scroll: { flexShrink: 1 },
  content: { paddingBottom: spacing.sm, maxWidth: 640, width: '100%', alignSelf: 'center' },
  note: { fontSize: 13, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
});
