import React, { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { t } from '../../i18n';
import { createFolder, deleteFolder, moveFolder, renameFolder } from '../../services/foldersRepo';
import { moveNote } from '../../services/notesRepo';
import {
  FolderHierarchyError,
  recursiveContentCounts,
  subtreeFolderIds,
  type FolderDeleteMode,
} from '../../services/folderTree';
import type { FolderMetadata, NoteMetadata } from '../../types/note';
import { folderContentsText } from '../../utils/folderText';
import { FolderPickerSheet } from './FolderPickerSheet';
import { ItemActionsMenu } from './ItemActionsMenu';
import { RenameDialog } from './RenameDialog';

type Target =
  | { kind: 'menu' | 'rename' | 'move'; folder: FolderMetadata }
  | { kind: 'create'; parentId: string | null }
  | { kind: 'moveNote'; note: NoteMetadata };

const NO_IDS: ReadonlySet<string> = new Set();

/** User-facing explanation for a failed folder or note move. */
function hierarchyErrorMessage(error: unknown): string {
  if (error instanceof FolderHierarchyError) {
    return error.reason === 'cycle' ? t.library.moveIntoItself : t.library.folderMissing;
  }
  return t.common.pleaseTryAgain;
}

/**
 * Folder and move actions shared by the library and folder screens: the
 * folder menu (rename, move, delete), creating a folder, and moving a note.
 * `folders` and `notes` are every live folder and note, used for the picker
 * tree and the delete confirmation counts.
 *
 * `onTrashed` returns true when the caller navigated away from the trashed
 * folder; the hook then skips refreshing the screen that is leaving.
 */
export function useFolderActions({ folders, notes, refresh, onTrashed }: {
  folders: FolderMetadata[];
  notes: NoteMetadata[];
  refresh: () => Promise<void>;
  onTrashed?: (folder: FolderMetadata) => boolean;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const close = useCallback(() => setTarget(null), []);
  const open = useCallback((folder: FolderMetadata) => setTarget({ kind: 'menu', folder }), []);
  const startCreateFolder = useCallback((parentId: string | null) => setTarget({ kind: 'create', parentId }), []);
  const startMoveNote = useCallback((note: NoteMetadata) => setTarget({ kind: 'moveNote', note }), []);

  const moveNoteTo = useCallback(async (note: NoteMetadata, folderId: string | null) => {
    try {
      await moveNote(note.id, folderId);
      await refresh();
    } catch (error) {
      if (__DEV__) console.warn('[FolderActions] move note failed', error);
      Alert.alert(t.library.couldNotMove, hierarchyErrorMessage(error));
    }
  }, [refresh]);

  const trash = useCallback(async (folder: FolderMetadata, mode: FolderDeleteMode) => {
    try {
      await deleteFolder(folder.id, mode);
      if (!onTrashed?.(folder)) await refresh();
    } catch (error) {
      if (__DEV__) console.warn('[FolderActions] delete folder failed', error);
      Alert.alert(t.library.couldNotDeleteFolder, t.common.pleaseTryAgain);
    }
  }, [onTrashed, refresh]);

  const confirmKeepContents = useCallback((folder: FolderMetadata) => {
    const parent = folder.parentId ? folders.find((f) => f.id === folder.parentId) : undefined;
    Alert.alert(
      t.library.deleteFolderTitle,
      t.library.deleteKeepContentsMessage(folder.name, parent?.name ?? t.library.backLabel),
      [
        { text: t.common.cancel, style: 'cancel' },
        { text: t.library.deleteFolderLabel, style: 'destructive', onPress: () => void trash(folder, 'keep-contents') },
      ],
    );
  }, [folders, trash]);

  const confirmTrashContents = useCallback((folder: FolderMetadata) => {
    const counts = recursiveContentCounts(folders, notes, folder.id);
    Alert.alert(
      t.library.deleteFolderAndContentsTitle,
      t.library.deleteFolderAndContentsMessage(folder.name, folderContentsText(counts.notes, counts.folders)),
      [
        { text: t.common.cancel, style: 'cancel' },
        { text: t.library.deleteAllLabel, style: 'destructive', onPress: () => void trash(folder, 'trash-contents') },
      ],
    );
  }, [folders, notes, trash]);

  const folder = target && 'folder' in target ? target.folder : undefined;
  const movingFolder = target?.kind === 'move' ? target.folder : undefined;
  const disabledIds = useMemo(
    () => movingFolder ? subtreeFolderIds(folders, movingFolder.id) : NO_IDS,
    [movingFolder, folders],
  );

  const element = <>
    <ItemActionsMenu
      visible={target?.kind === 'menu'}
      title={folder?.name}
      actions={folder && target?.kind === 'menu' ? [
        { key: 'rename', label: t.common.rename, onPress: () => setTarget({ kind: 'rename', folder }) },
        { key: 'move', label: t.library.moveToFolder, onPress: () => setTarget({ kind: 'move', folder }) },
        { key: 'keepContents', label: t.library.deleteKeepContentsLabel, destructive: true, afterDismiss: true,
          onPress: () => confirmKeepContents(folder) },
        { key: 'trashContents', label: t.library.deleteFolderAndContentsLabel, destructive: true, afterDismiss: true,
          onPress: () => confirmTrashContents(folder) },
      ] : []}
      onClose={close}
    />
    <RenameDialog
      visible={target?.kind === 'rename'}
      title={t.library.renameFolderTitle}
      initialValue={folder?.name ?? ''}
      placeholder={t.library.folderNamePlaceholder}
      onCancel={close}
      onConfirm={async (value) => {
        if (folder) {
          try {
            await renameFolder(folder.id, value);
            await refresh();
          } catch (error) {
            if (__DEV__) console.warn('[FolderActions] rename failed', error);
            Alert.alert(t.common.pleaseTryAgain);
          }
        }
        close();
      }}
    />
    <RenameDialog
      visible={target?.kind === 'create'}
      title={t.library.newFolderTitle}
      initialValue=""
      placeholder={t.library.folderNamePlaceholder}
      confirmLabel={t.common.create}
      onCancel={close}
      onConfirm={async (value) => {
        if (target?.kind === 'create' && value.trim()) {
          try {
            await createFolder(value, target.parentId);
            await refresh();
          } catch (error) {
            if (__DEV__) console.warn('[FolderActions] create folder failed', error);
            Alert.alert(t.library.couldNotCreateFolder, hierarchyErrorMessage(error));
          }
        }
        close();
      }}
    />
    <FolderPickerSheet
      visible={target?.kind === 'move' || target?.kind === 'moveNote'}
      folders={folders}
      currentFolderId={target?.kind === 'moveNote' ? target.note.folderId : folder?.parentId ?? null}
      disabledIds={disabledIds}
      onPick={async (destination) => {
        if (target?.kind === 'moveNote') {
          await moveNoteTo(target.note, destination);
          return;
        }
        if (target?.kind !== 'move') return;
        try {
          await moveFolder(target.folder.id, destination);
          await refresh();
        } catch (error) {
          if (__DEV__) console.warn('[FolderActions] move folder failed', error);
          Alert.alert(t.library.couldNotMove, hierarchyErrorMessage(error));
        }
      }}
      onClose={close}
    />
  </>;

  return { open, startCreateFolder, startMoveNote, moveNoteTo, element };
}
