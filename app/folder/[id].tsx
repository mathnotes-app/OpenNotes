import { Covers } from '../../src/notebookTools/Covers';
import { Sheet } from '../../src/components/ui/Sheet';
import { trashNote } from '../../src/services/trash';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../../src/i18n';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { LibraryHeader } from '../../src/components/library/LibraryHeader';
import { LibrarySection } from '../../src/components/library/LibrarySection';
import { NewItemFAB } from '../../src/components/library/NewItemFAB';
import { FolderCard } from '../../src/components/library/FolderCard';
import { FolderBreadcrumbs } from '../../src/components/library/FolderBreadcrumbs';
import { NoteCard } from '../../src/components/library/NoteCard';
import { EmptyState } from '../../src/components/library/EmptyState';
import { ItemActionsMenu } from '../../src/components/library/ItemActionsMenu';
import { iCloudDriveActions } from '../../src/components/library/iCloudDriveActions';
import { useDriveLibraryRefresh } from '../../src/hooks/useICloudDrive';
import { RenameDialog } from '../../src/components/library/RenameDialog';
import { FolderPickerSheet } from '../../src/components/library/FolderPickerSheet';
import { CreateNoteBackgroundSheet } from '../../src/components/library/CreateNoteBackgroundSheet';
import { hierarchyErrorMessage, useFolderActions } from '../../src/components/library/useFolderActions';
import { useTheme } from '../../src/hooks/useTheme';
import { useNoteCover } from '../../src/hooks/useNoteCover';
import { spacing } from '../../src/theme/spacing';
import { createNote, listAllMetadata, moveNote, renameNote } from '../../src/services/notesRepo';
import { createPdfNoteFromPicker } from '../../src/services/pdfImportService';
import { createFolder, listFolders } from '../../src/services/foldersRepo';
import { directContentCounts, folderPath } from '../../src/services/folderTree';
import type { BackgroundType, FolderMetadata, LineSpacing, NoteMetadata } from '../../src/types/note';

type Action =
  | { kind: 'newItem' }
  | { kind: 'createNoteBackground' }
  | { kind: 'createFolder' }
  | { kind: 'presets'; note: NoteMetadata }
  | { kind: 'noteMenu'; note: NoteMetadata }
  | { kind: 'renameNote'; note: NoteMetadata }
  | { kind: 'moveNote'; note: NoteMetadata };

export default function FolderScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [allFolders, setAllFolders] = useState<FolderMetadata[]>([]);
  const [allNotes, setAllNotes] = useState<NoteMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<Action | null>(null);
  const creatingNoteRef = React.useRef(false);

  const refresh = useCallback(async () => {
    const [folders, notes] = await Promise.all([listFolders(), listAllMetadata()]);
    setAllFolders(folders);
    setAllNotes(notes);
    setLoading(false);
  }, []);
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

  // After this folder is trashed from its own menu the screen pops away; keep
  // showing it while it animates out instead of flashing "not available".
  const leavingRef = React.useRef<FolderMetadata | null>(null);
  const liveFolder = useMemo(() => allFolders.find((f) => f.id === id) ?? null, [allFolders, id]);
  const folder = liveFolder ?? leavingRef.current;
  const path = useMemo(() => (id ? folderPath(allFolders, id) : []), [allFolders, id]);
  const childFolders = useMemo(
    () => allFolders.filter((f) => f.parentId === id).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    [allFolders, id],
  );
  const notes = useMemo(
    () => allNotes.filter((n) => n.folderId === id).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    [allNotes, id],
  );
  const contentCounts = useMemo(() => directContentCounts(allFolders, allNotes), [allFolders, allNotes]);

  /** Pops back to an ancestor already in the stack, or replaces this screen with it. */
  const navigateTo = useCallback((folderId: string | null) => {
    router.dismissTo(folderId ? `/folder/${folderId}` : '/');
  }, [router]);

  const folderActions = useFolderActions({
    folders: allFolders,
    notes: allNotes,
    refresh,
    onTrashed: (trashed) => {
      if (trashed.id !== id) return;
      leavingRef.current = trashed;
      navigateTo(trashed.parentId);
    },
  });

  const openFolder = useCallback((folderId: string) => {
    void Haptics.selectionAsync();
    router.push(`/folder/${folderId}`);
  }, [router]);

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

  const moveNoteTo = useCallback(async (note: NoteMetadata, folderId: string | null) => {
    try {
      await moveNote(note.id, folderId);
      await refresh();
    } catch (error) {
      if (__DEV__) console.warn('[FolderScreen] move note failed', error);
      Alert.alert(t.library.couldNotMove, hierarchyErrorMessage(error));
    }
  }, [refresh]);

  if (!id || loading || !folder) {
    return (
      <SafeAreaView
        edges={['top']}
        style={[styles.flex, { backgroundColor: theme.colors.background }]}
      >
        <LibraryHeader
          title={t.common.folder}
          showBack
          onBack={() => navigateTo(null)}
        />
        {loading ? (
          <View style={styles.loader}>
            <ActivityIndicator color={theme.colors.accent} />
          </View>
        ) : (
          <EmptyState title={t.library.folderMissing} subtitle="" iconName="folder-open-outline" />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      <LibraryHeader
        title={folder.name}
        showBack
        onBack={() => navigateTo(folder.parentId)}
        rightActions={[{
          key: 'folderActions',
          icon: 'ellipsis-horizontal-circle-outline',
          accessibilityLabel: t.preferences.folderActions,
          onPress: () => folderActions.open(folder),
        }]}
      />
      <FolderBreadcrumbs path={path} onNavigate={navigateTo} />

      {notes.length === 0 && childFolders.length === 0 ? (
        <EmptyState
          title={t.library.emptyFolderTitle}
          subtitle={t.library.emptyFolderSubtitle(folder.name)}
          iconName="folder-open-outline"
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {childFolders.length > 0 ? (
            <LibrarySection title={t.library.foldersSection}>
              <View style={styles.list}>
                {childFolders.map((child) => (
                  <FolderCard
                    key={child.id}
                    folder={child}
                    noteCount={contentCounts.get(child.id)?.notes ?? 0}
                    folderCount={contentCounts.get(child.id)?.folders ?? 0}
                    onPress={() => openFolder(child.id)}
                    onLongPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      folderActions.open(child);
                    }}
                    onMenuPress={() => folderActions.open(child)}
                  />
                ))}
              </View>
            </LibrarySection>
          ) : null}
          {notes.length > 0 ? (
            <LibrarySection title={childFolders.length > 0 ? t.library.notesSection : ''}>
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
            </LibrarySection>
          ) : null}
        </ScrollView>
      )}

      <NewItemFAB onPress={() => setAction({ kind: 'newItem' })} />

      <ItemActionsMenu
        visible={action?.kind === 'newItem'}
        title={t.library.createTitle}
        actions={[
          { key: 'note', label: t.library.newNote, onPress: () => setAction({ kind: 'createNoteBackground' }) },
          {
            key: 'import', label: 'Import PDF, photo, text or Markdown', afterDismiss: true,
            onPress: () => void handleCreateNote('pdf', '', 'standard'),
          },
          { key: 'folder', label: t.library.newFolder, onPress: () => setAction({ kind: 'createFolder' }) },
        ]}
        onClose={() => setAction(null)}
      />

      <CreateNoteBackgroundSheet
        visible={action?.kind === 'createNoteBackground'}
        onPick={(type, title, lineSpacing) => void handleCreateNote(type, title, lineSpacing)}
        onClose={() => setAction(null)}
      />

      <RenameDialog
        visible={action?.kind === 'createFolder'}
        title={t.library.newFolderTitle}
        initialValue=""
        placeholder={t.library.folderNamePlaceholder}
        confirmLabel={t.common.create}
        onCancel={() => setAction(null)}
        onConfirm={async (value) => {
          if (value.trim()) {
            try {
              await createFolder(value, folder.id);
              await refresh();
            } catch (error) {
              if (__DEV__) console.warn('[FolderScreen] create folder failed', error);
              Alert.alert(t.library.couldNotCreateFolder, hierarchyErrorMessage(error));
            }
          }
          setAction(null);
        }}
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
                  onPress: () => void moveNoteTo(action.note, null),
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

      {folderActions.element}

      <FolderPickerSheet
        visible={action?.kind === 'moveNote'}
        folders={allFolders}
        currentFolderId={action?.kind === 'moveNote' ? action.note.folderId : null}
        onPick={(folderId) => {
          if (action?.kind === 'moveNote') void moveNoteTo(action.note, folderId);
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
