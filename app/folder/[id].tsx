import { Covers } from '../../src/notebookTools/Covers';
import { Sheet } from '../../src/components/ui/Sheet';
import { trashNote } from '../../src/services/trash';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../../src/i18n';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { LibraryHeader } from '../../src/components/library/LibraryHeader';
import { NewItemFAB } from '../../src/components/library/NewItemFAB';
import { NoteCard } from '../../src/components/library/NoteCard';
import { EmptyState } from '../../src/components/library/EmptyState';
import { ItemActionsMenu } from '../../src/components/library/ItemActionsMenu';
import { iCloudDriveActions } from '../../src/components/library/iCloudDriveActions';
import { useDriveLibraryRefresh } from '../../src/hooks/useICloudDrive';
import { RenameDialog } from '../../src/components/library/RenameDialog';
import { FolderPickerSheet } from '../../src/components/library/FolderPickerSheet';
import { CreateNoteBackgroundSheet } from '../../src/components/library/CreateNoteBackgroundSheet';
import { useTheme } from '../../src/hooks/useTheme';
import { useNoteCover } from '../../src/hooks/useNoteCover';
import { spacing } from '../../src/theme/spacing';
import {
  createNote,

  listNotes,
  moveNote,
  renameNote,
} from '../../src/services/notesRepo';
import { createPdfNoteFromPicker } from '../../src/services/pdfImportService';
import {
  getFolder,
  listFolders,
  renameFolder,
} from '../../src/services/foldersRepo';
import type { BackgroundType, FolderMetadata, LineSpacing, NoteMetadata } from '../../src/types/note';

type Action =
  | { kind: 'createNoteBackground' }
  | { kind: 'presets'; note: NoteMetadata }
  | { kind: 'noteMenu'; note: NoteMetadata }
  | { kind: 'renameNote'; note: NoteMetadata }
  | { kind: 'renameFolder' }
  | { kind: 'moveNote'; note: NoteMetadata };

export default function FolderScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [folder, setFolder] = useState<FolderMetadata | null>(null);
  const [notes, setNotes] = useState<NoteMetadata[]>([]);
  const [allFolders, setAllFolders] = useState<FolderMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<Action | null>(null);
  const creatingNoteRef = React.useRef(false);

  const refresh = useCallback(async () => {
    if (!id) return;
    const [f, n, folders] = await Promise.all([
      getFolder(id),
      listNotes(id),
      listFolders(),
    ]);
    setFolder(f);
    setNotes(n.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)));
    setAllFolders(folders);
    setLoading(false);
  }, [id]);
  const { preset, chooseCover, removeCover, presentPendingCover } = useNoteCover(refresh);
  useDriveLibraryRefresh(refresh);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const handleCreateNote = useCallback(async (backgroundType: BackgroundType, title: string, lineSpacing: LineSpacing) => {
    if (!folder || creatingNoteRef.current) return;
    creatingNoteRef.current = true;
    setAction(null);
    void Haptics.selectionAsync();
    try {
      if (backgroundType !== 'pdf') {
        const meta = await createNote({
          folderId: folder.id,
          backgroundType,
          lineSpacing,
          title: title.trim() || undefined,
        });
        router.push(`/note/${meta.id}`);
        return;
      }

      const meta = await createPdfNoteFromPicker({ folderId: folder.id, title });
      if (meta) {
        router.push(`/note/${meta.id}`);
      }
    } catch (error) {
      if (__DEV__) console.warn('[FolderScreen] create note failed', error);
      Alert.alert(t.library.couldNotCreateNote, t.common.pleaseTryAgain);
    } finally {
      creatingNoteRef.current = false;
    }
  }, [folder, router]);

  const confirmDeleteNote = useCallback((note: NoteMetadata) => {
    Alert.alert(
      t.library.deleteNoteTitle,
      "You can restore this notebook from Trash.",
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete,
          style: 'destructive',
          onPress: async () => {
            try {
              await trashNote(note.id);
              await refresh();
            } catch (error) {
              if (__DEV__) console.warn('[FolderScreen] delete note failed', error);
              Alert.alert(t.library.couldNotDeleteNote, t.common.pleaseTryAgain);
            }
          },
        },
      ],
    );
  }, [refresh]);

  if (!id || (loading && !folder)) {
    return (
      <SafeAreaView
        edges={['top']}
        style={[styles.flex, { backgroundColor: theme.colors.background }]}
      >
        <LibraryHeader
          title={t.common.folder}
          showBack
          onBack={() => router.replace('/')}
        />
        <View style={styles.loader}>
          <ActivityIndicator color={theme.colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <LibraryHeader
        title={folder?.name ?? t.common.folder}
        showBack
        onBack={() => router.replace('/')}
        rightIcon="create-outline"
        onRightPress={() => setAction({ kind: 'renameFolder' })}
      />

      {notes.length === 0 ? (
        <EmptyState
          title={t.library.emptyFolderTitle}
          subtitle={t.library.emptyFolderSubtitle(folder?.name ?? t.library.thisFolder)}
          iconName="folder-open-outline"
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.list}>
            {notes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                onPress={() => {
                  router.push(`/note/${note.id}`);
                }}
                onLongPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setAction({ kind: 'noteMenu', note });
                }}
                onMenuPress={() => setAction({ kind: 'noteMenu', note })}
              />
            ))}
          </View>
        </ScrollView>
      )}

      <NewItemFAB onPress={() => setAction({ kind: 'createNoteBackground' })} />

      <CreateNoteBackgroundSheet
        visible={action?.kind === 'createNoteBackground'}
        onPick={(type, title, lineSpacing) => void handleCreateNote(type, title, lineSpacing)}
        onClose={() => setAction(null)}
      />

      <Sheet visible={action?.kind === 'presets'} onClose={() => setAction(null)}>
        {action?.kind === 'presets' && <Covers select={async uri => {
          await preset(action.note, uri);
          setAction(null);
        }} />}
      </Sheet>
      <ItemActionsMenu
        visible={action?.kind === 'noteMenu'}
        onDismiss={presentPendingCover}
        title={action?.kind === 'noteMenu' ? action.note.title : undefined}
        actions={
          action?.kind === 'noteMenu'
            ? [
                { key: 'presets', label: 'Preset covers', afterDismiss: true, onPress: () => setAction({ kind: 'presets', note: action.note }) },
                { key: 'cover', label: t.preferences.chooseCover, onPress: () => chooseCover(action.note) },
                ...iCloudDriveActions(action.note),
                ...(action.note.customCoverUri ? [{ key: 'removeCover', label: t.preferences.removeCover, onPress: () => void removeCover(action.note) }] : []),
                {
                  key: 'rename',
                  label: t.common.rename,
                  onPress: () => setAction({ kind: 'renameNote', note: action.note }),
                },
                {
                  key: 'moveRoot',
                  label: t.library.moveToRoot,
                  onPress: async () => {
                    await moveNote(action.note.id, null);
                    await refresh();
                  },
                },
                {
                  key: 'move',
                  label: t.library.moveToFolder,
                  onPress: () => setAction({ kind: 'moveNote', note: action.note }),
                },
                {
                  key: 'delete', afterDismiss: true,
                  label: t.common.delete,
                  destructive: true,
                  onPress: () => confirmDeleteNote(action.note),
                },
              ]
            : []
        }
        onClose={() => setAction(null)}
      />

      <RenameDialog
        visible={action?.kind === 'renameNote'}
        title={t.library.renameNoteTitle}
        initialValue={action?.kind === 'renameNote' ? action.note.title : ''}
        placeholder={t.library.noteTitlePlaceholder}
        onCancel={() => setAction(null)}
        onConfirm={async (value) => {
          if (action?.kind === 'renameNote') {
            await renameNote(action.note.id, value);
            await refresh();
          }
          setAction(null);
        }}
      />

      <RenameDialog
        visible={action?.kind === 'renameFolder'}
        title={t.library.renameFolderTitle}
        initialValue={folder?.name ?? ''}
        placeholder={t.library.folderNamePlaceholder}
        onCancel={() => setAction(null)}
        onConfirm={async (value) => {
          if (folder) {
            await renameFolder(folder.id, value);
            await refresh();
          }
          setAction(null);
        }}
      />

      <FolderPickerSheet
        visible={action?.kind === 'moveNote'}
        folders={allFolders.filter((f) => f.id !== folder?.id)}
        currentFolderId={action?.kind === 'moveNote' ? action.note.folderId : null}
        allowMoveToRoot
        onPick={async (folderId) => {
          if (action?.kind === 'moveNote') {
            await moveNote(action.note.id, folderId);
            await refresh();
          }
        }}
        onClose={() => setAction(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxxl * 2,
    paddingHorizontal: spacing.lg,
  },
  list: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    columnGap: spacing.md,
    rowGap: spacing.lg,
  },
});
