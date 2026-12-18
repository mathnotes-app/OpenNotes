import { Trash, type TrashItem } from '../src/notebookTools/Trash';
import { listTrash, changeTrash } from '../src/services/trash';
import { Covers } from '../src/notebookTools/Covers';
import { Sheet } from '../src/components/ui/Sheet';
import { trashNote } from '../src/services/trash';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { LibraryHeader } from '../src/components/library/LibraryHeader';
import { NewItemFAB } from '../src/components/library/NewItemFAB';
import { FolderCard } from '../src/components/library/FolderCard';
import { NoteCard } from '../src/components/library/NoteCard';
import { EmptyState } from '../src/components/library/EmptyState';
import { ItemActionsMenu } from '../src/components/library/ItemActionsMenu';
import { iCloudDriveActions } from '../src/components/library/iCloudDriveActions';
import { useDriveLibraryRefresh } from '../src/hooks/useICloudDrive';
import { RenameDialog } from '../src/components/library/RenameDialog';
import { FolderPickerSheet } from '../src/components/library/FolderPickerSheet';
import { CreateNoteBackgroundSheet } from '../src/components/library/CreateNoteBackgroundSheet';
import { OnboardingExperience } from '../src/components/onboarding/OnboardingExperience';
import { CommunityInviteSheet } from '../src/components/library/CommunityInviteSheet';
import { OpenNotesSheet } from '../src/components/library/OpenNotesSheet';
import { MathNotesInvitation } from '../src/components/library/MathNotesInvitation';
import { PreferencesSheet } from '../src/components/ui/PreferencesSheet';
import { LibrarySection } from '../src/components/library/LibrarySection';
import { LibraryColumns, type LibrarySelection } from '../src/components/library/LibraryColumns';
import { useOnboarding } from '../src/hooks/useOnboarding';
import { useBackup } from '../src/hooks/useBackup';
import { useLibrarySupport } from '../src/hooks/useLibrarySupport';
import { useNoteCover } from '../src/hooks/useNoteCover';
import { useTheme } from '../src/hooks/useTheme';
import { usePreferences } from '../src/hooks/Preferences';
import { spacing } from '../src/theme/spacing';
import {
  createNote,

  listAllMetadata,
  moveNote,
  renameNote,
} from '../src/services/notesRepo';
import { createPdfNoteFromPicker } from '../src/services/pdfImportService';
import { createFolder, listFolders } from '../src/services/foldersRepo';
import { directContentCounts } from '../src/services/folderTree';
import { hierarchyErrorMessage, useFolderActions } from '../src/components/library/useFolderActions';
import type { BackgroundType, FolderMetadata, LineSpacing, NoteMetadata } from '../src/types/note';
import { t } from '../src/i18n';

type Action =
  | { kind: 'newItem' }
  | { kind: 'preferences' }
  | { kind: 'openNotes' }
  | { kind: 'community' }
  | { kind: 'createNoteBackground' }
  | { kind: 'presets'; note: NoteMetadata }
  | { kind: 'noteMenu'; note: NoteMetadata }
  | { kind: 'renameNote'; note: NoteMetadata }
  | { kind: 'createFolder' }
  | { kind: 'moveNote'; note: NoteMetadata };

export default function LibraryScreen() {
  const theme = useTheme();
  const { libraryLayout } = usePreferences();
  const router = useRouter();
  const [trash, setTrash] = useState<TrashItem[] | null>(null);
  const [notes, setNotes] = useState<NoteMetadata[]>([]);
  const [folders, setFolders] = useState<FolderMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<Action | null>(null);
  const [selection, setSelection] = useState<LibrarySelection>({ kind: 'all' });
  const creatingNoteRef = useRef(false);
  const onboarding = useOnboarding();

  const refresh = useCallback(async () => {
    const [allNotes, allFolders] = await Promise.all([
      listAllMetadata(),
      listFolders(),
    ]);
    setNotes(allNotes);
    setFolders(allFolders);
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

  const closeSupport = useCallback(() => setAction(null), []);
  const showCommunity = useCallback(
    () => setAction({ kind: 'community' }),
    [],
  );
  const {
    backupSupported,
    backupEnabled,
    backupSubtitle,
    toggleBackup,
    setBackupPreference,
  } = useBackup(refresh, onboarding.ready && !onboarding.visible);
  const { dismissCommunity, joinCommunity, rateOpenNotes } = useLibrarySupport({
    canShowAutomaticPrompt:
      onboarding.ready && !onboarding.visible && action === null,
    onClose: closeSupport,
    onShowCommunity: showCommunity,
  });

  const rootNotes = useMemo(
    () =>
      notes
        .filter((n) => n.folderId === null)
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    [notes],
  );
  const sortedNotes = useMemo(() => [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [notes]);
  useEffect(() => {
    if (selection.kind === 'folder' && !loading && !folders.some(folder => folder.id === selection.id))
      setSelection({ kind: 'all' });
  }, [folders, loading, selection]);
  const contentCounts = useMemo(() => directContentCounts(folders, notes), [folders, notes]);
  const sortedFolders = useMemo(
    () => [...folders].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    [folders],
  );
  const rootFolders = useMemo(() => sortedFolders.filter((f) => f.parentId === null), [sortedFolders]);
  const folderActions = useFolderActions({ folders, notes, refresh });
  const selectedFolderId = libraryLayout === 'columns' && selection.kind === 'folder' ? selection.id : null;

  const openNote = useCallback(
    (id: string) => {
      void Haptics.selectionAsync();
      router.push(`/note/${id}`);
    },
    [router],
  );

  const openFolder = useCallback(
    (id: string) => {
      void Haptics.selectionAsync();
      router.push(`/folder/${id}`);
    },
    [router],
  );

  const handleCreateNote = useCallback(async (backgroundType: BackgroundType, title: string, lineSpacing: LineSpacing) => {
    if (creatingNoteRef.current) return;
    creatingNoteRef.current = true;
    setAction(null);
    try {
      if (backgroundType !== 'pdf') {
        const meta = await createNote({
          folderId: selectedFolderId,
          backgroundType,
          lineSpacing,
          title: title.trim() || undefined,
        });
        openNote(meta.id);
        return;
      }

      const meta = await createPdfNoteFromPicker({ folderId: selectedFolderId, title });
      if (meta) {
        openNote(meta.id);
      }
    } catch (error) {
      if (__DEV__) console.warn('[LibraryScreen] create note failed', error);
      Alert.alert(t.library.couldNotCreateNote, t.common.pleaseTryAgain);
    } finally {
      creatingNoteRef.current = false;
    }
  }, [openNote, selectedFolderId]);

  const handleCreateFolder = useCallback(() => {
    setAction({ kind: 'createFolder' });
  }, []);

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
              if (__DEV__) console.warn('[LibraryScreen] delete note failed', error);
              Alert.alert(t.library.couldNotDeleteNote, t.common.pleaseTryAgain);
            }
          },
        },
      ],
    );
  }, [refresh]);


  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.colors.background }]}>
      {trash && <Trash items={trash} dark={theme.isDark} close={() => setTrash(null)} change={async (item, purge) => {
        await changeTrash(item, purge);
        await refresh();
        const next = await listTrash();
        setTrash(old => old ? next : null);
      }} />}
      <LibraryHeader
        title="OpenNotes"
        rightActions={[
          { key: 'trash', icon: 'trash-outline', accessibilityLabel: 'Trash',
            onPress: () => void listTrash().then(setTrash).catch(() => Alert.alert(t.common.pleaseTryAgain)) },
          {
            key: 'preferences', icon: 'settings-outline',
            accessibilityLabel: t.preferences.title,
            onPress: () => setAction({ kind: 'preferences' }),
          },
          {
            key: 'openNotes',
            icon: 'heart-outline',
            accessibilityLabel: t.library.supportA11y,
            onPress: () => setAction({ kind: 'openNotes' }),
          },
        ]}
      />
      {!loading && onboarding.ready && !onboarding.visible ? (
        <MathNotesInvitation noteCount={notes.length} />
      ) : null}
      {loading || !onboarding.ready ? (
        <View style={styles.loader}>
          <ActivityIndicator color={theme.colors.accent} />
        </View>
      ) : libraryLayout === 'columns' ? (
        <LibraryColumns folders={sortedFolders} notes={sortedNotes} selection={selection} onSelect={setSelection}
          onOpenNote={note => openNote(note.id)} onNoteMenu={note => setAction({ kind: 'noteMenu', note })}
          onFolderMenu={folderActions.open} />
      ) : rootFolders.length === 0 && rootNotes.length === 0 ? (
        <EmptyState
          title={t.library.emptyTitle}
          subtitle={t.library.emptySubtitle}
          iconName="document-outline"
        />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {rootFolders.length > 0 ? (
            <LibrarySection title={t.library.foldersSection}>
              <View style={styles.list}>
                {rootFolders.map((folder) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    noteCount={contentCounts.get(folder.id)?.notes ?? 0}
                    folderCount={contentCounts.get(folder.id)?.folders ?? 0}
                    onPress={() => openFolder(folder.id)}
                    onLongPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      folderActions.open(folder);
                    }}
                    onMenuPress={() => folderActions.open(folder)}
                  />
                ))}
              </View>
            </LibrarySection>
          ) : null}

          {rootNotes.length > 0 ? (
            <LibrarySection title={rootFolders.length > 0 ? t.library.notesSection : ''}>
              <View style={styles.list}>
                {rootNotes.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    onPress={() => openNote(note.id)}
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

      <OpenNotesSheet
        visible={action?.kind === 'openNotes'}
        onClose={() => setAction(null)}
        onJoinCommunity={() => void joinCommunity()}
        onRate={() => void rateOpenNotes()}
        onViewIntroduction={() => {
          setAction(null);
          onboarding.show();
        }}
        backupSupported={backupSupported}
        backupEnabled={backupEnabled}
        backupSubtitle={backupSubtitle}
        onToggleBackup={toggleBackup}
      />

      <PreferencesSheet visible={action?.kind === 'preferences'} onClose={() => setAction(null)} />

      <CommunityInviteSheet
        visible={action?.kind === 'community'}
        onClose={() => void dismissCommunity()}
        onJoin={() => void joinCommunity()}
      />

      <OnboardingExperience
        visible={onboarding.ready && onboarding.visible}
        onComplete={onboarding.finish}
        showBackupSlide={backupSupported}
        onChooseBackup={setBackupPreference}
      />

      <ItemActionsMenu
        visible={action?.kind === 'newItem'}
        title={t.library.createTitle}
        actions={[
          {
            key: 'note',
            label: t.library.newNote,
            onPress: () => setAction({ kind: 'createNoteBackground' }),
          },
          {
            key: 'import', label: 'Import PDF, photo, text or Markdown', afterDismiss: true,
            onPress: () => void handleCreateNote('pdf', '', 'standard'),
          },
          {
            key: 'folder',
            label: t.library.newFolder,
            onPress: handleCreateFolder,
          },
        ]}
        onClose={() => setAction(null)}
      />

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
        visible={action?.kind === 'createFolder'}
        title={t.library.newFolderTitle}
        initialValue=""
        placeholder={t.library.folderNamePlaceholder}
        confirmLabel={t.common.create}
        onCancel={() => setAction(null)}
        onConfirm={async (value) => {
          if (!value.trim()) {
            setAction(null);
            return;
          }
          try {
            await createFolder(value, selectedFolderId);
            await refresh();
          } catch (error) {
            if (__DEV__) console.warn('[LibraryScreen] create folder failed', error);
            Alert.alert(t.library.couldNotCreateFolder, hierarchyErrorMessage(error));
          }
          setAction(null);
        }}
      />

      {folderActions.element}

      <FolderPickerSheet
        visible={action?.kind === 'moveNote'}
        folders={sortedFolders}
        currentFolderId={action?.kind === 'moveNote' ? action.note.folderId : null}
        onPick={async (folderId) => {
          if (action?.kind !== 'moveNote') return;
          try {
            await moveNote(action.note.id, folderId);
            await refresh();
          } catch (error) {
            if (__DEV__) console.warn('[LibraryScreen] move note failed', error);
            Alert.alert(t.library.couldNotMove, hierarchyErrorMessage(error));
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
