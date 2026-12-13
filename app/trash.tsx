import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { t } from '../src/i18n';
import { LibraryHeader } from '../src/components/library/LibraryHeader';
import { NoteCard } from '../src/components/library/NoteCard';
import { EmptyState } from '../src/components/library/EmptyState';
import { ItemActionsMenu } from '../src/components/library/ItemActionsMenu';
import { useTheme } from '../src/hooks/useTheme';
import { spacing } from '../src/theme/spacing';
import { typography } from '../src/theme/typography';
import { emptyTrash, listTrashedNotes, purgeNote, restoreNote } from '../src/services/notesRepo';
import { trashDaysLeft } from '../src/utils/trashPolicy';
import type { NoteMetadata } from '../src/types/note';

export default function RecentlyDeletedScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [notes, setNotes] = useState<NoteMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [menuNote, setMenuNote] = useState<NoteMetadata | null>(null);

  const refresh = useCallback(async () => {
    setNotes(await listTrashedNotes());
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const restore = useCallback(async (note: NoteMetadata) => {
    try {
      await restoreNote(note.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refresh();
    } catch (error) {
      if (__DEV__) console.warn('[RecentlyDeleted] restore failed', error);
      Alert.alert(t.library.couldNotRestoreNote, t.common.pleaseTryAgain);
    }
  }, [refresh]);

  const confirmPurge = useCallback((note: NoteMetadata) => {
    Alert.alert(t.library.deleteNoteTitle, t.library.deleteNoteMessage(note.title), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.library.deletePermanently,
        style: 'destructive',
        onPress: async () => {
          try {
            await purgeNote(note.id);
            await refresh();
          } catch (error) {
            if (__DEV__) console.warn('[RecentlyDeleted] delete failed', error);
            Alert.alert(t.library.couldNotDeleteNote, t.common.pleaseTryAgain);
          }
        },
      },
    ]);
  }, [refresh]);

  const confirmEmpty = useCallback(() => {
    Alert.alert(t.library.emptyTrashTitle, t.library.emptyTrashMessage(t.library.noteCount(notes.length)), [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.library.deleteAllLabel,
        style: 'destructive',
        onPress: async () => {
          try {
            await emptyTrash();
            await refresh();
          } catch (error) {
            if (__DEV__) console.warn('[RecentlyDeleted] empty failed', error);
            Alert.alert(t.library.couldNotDeleteNote, t.common.pleaseTryAgain);
          }
        },
      },
    ]);
  }, [notes.length, refresh]);

  const now = new Date().toISOString();
  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <LibraryHeader
        title={t.library.recentlyDeleted}
        showBack
        onBack={() => router.back()}
        rightLabel={notes.length > 0 ? t.library.emptyTrash : undefined}
        onRightPress={notes.length > 0 ? confirmEmpty : undefined}
      />
      {loading ? (
        <View style={styles.loader}><ActivityIndicator color={theme.colors.accent} /></View>
      ) : notes.length === 0 ? (
        <EmptyState title={t.library.recentlyDeletedEmpty} subtitle={t.library.recentlyDeletedHint} iconName="trash-outline" />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text style={[typography.footnote, styles.hint, { color: theme.colors.textSecondary }]}>
            {t.library.recentlyDeletedHint}
          </Text>
          <View style={styles.list}>
            {notes.map(note => (
              <View key={note.id} testID={`trashed-${note.id}`}>
                <NoteCard
                  note={note}
                  onPress={() => setMenuNote(note)}
                  onLongPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    setMenuNote(note);
                  }}
                  onMenuPress={() => setMenuNote(note)}
                />
                <Text style={[typography.caption, styles.daysLeft, { color: theme.colors.textTertiary }]}>
                  {t.library.trashDaysLeft(trashDaysLeft(note, now))}
                </Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
      <ItemActionsMenu
        visible={menuNote !== null}
        title={menuNote?.title}
        actions={menuNote ? [
          { key: 'restore', label: t.library.restore, onPress: () => void restore(menuNote) },
          { key: 'purge', label: t.library.deletePermanently, destructive: true, onPress: () => confirmPurge(menuNote) },
        ] : []}
        onClose={() => setMenuNote(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loader: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingTop: spacing.md, paddingBottom: spacing.xxxl * 2, paddingHorizontal: spacing.lg },
  hint: { marginBottom: spacing.lg },
  list: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.lg },
  daysLeft: { paddingTop: spacing.xs },
});
