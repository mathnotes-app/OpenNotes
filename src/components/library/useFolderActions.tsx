import React, { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { t } from '../../i18n';
import { deleteFolder, moveFolder, renameFolder } from '../../services/foldersRepo';
import {
  descendantFolderIds,
  FolderHierarchyError,
  recursiveContentCounts,
  type FolderDeleteMode,
} from '../../services/folderTree';
import type { FolderMetadata, NoteMetadata } from '../../types/note';
import { folderContentsText } from '../../utils/folderText';
import { FolderPickerSheet } from './FolderPickerSheet';
import { ItemActionsMenu } from './ItemActionsMenu';
import { RenameDialog } from './RenameDialog';

type Stage = 'menu' | 'rename' | 'move';

/** User-facing explanation for a failed folder or note move. */
export function hierarchyErrorMessage(error: unknown): string {
  if (error instanceof FolderHierarchyError) {
    return error.reason === 'cycle' ? t.library.moveIntoItself : t.library.folderMissing;
  }
  return t.common.pleaseTryAgain;
}

/**
 * Folder menu (rename, move, delete) shared by the library and folder screens.
 * `folders` and `notes` are every live folder and note, used for the picker
 * tree and the delete confirmation counts.
 */
export function useFolderActions({ folders, notes, refresh, onTrashed }: {
  folders: FolderMetadata[];
  notes: NoteMetadata[];
  refresh: () => Promise<void>;
  onTrashed?: (folder: FolderMetadata) => void;
}): { open: (folder: FolderMetadata) => void; element: React.ReactNode } {
  const [target, setTarget] = useState<{ folder: FolderMetadata; stage: Stage } | null>(null);
  const close = useCallback(() => setTarget(null), []);
  const open = useCallback((folder: FolderMetadata) => setTarget({ folder, stage: 'menu' }), []);

  const trash = useCallback(async (folder: FolderMetadata, mode: FolderDeleteMode) => {
    try {
      await deleteFolder(folder.id, mode);
      onTrashed?.(folder);
      await refresh();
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

  const folder = target?.folder;
  const disabledIds = useMemo(
    () => folder ? new Set([folder.id, ...descendantFolderIds(folders, folder.id)]) : new Set<string>(),
    [folder, folders],
  );

  const element = <>
    <ItemActionsMenu
      visible={target?.stage === 'menu'}
      title={folder?.name}
      actions={folder && target?.stage === 'menu' ? [
        { key: 'rename', label: t.common.rename, onPress: () => setTarget({ folder, stage: 'rename' }) },
        { key: 'move', label: t.library.moveToFolder, onPress: () => setTarget({ folder, stage: 'move' }) },
        { key: 'keepContents', label: t.library.deleteKeepContentsLabel, destructive: true, afterDismiss: true,
          onPress: () => confirmKeepContents(folder) },
        { key: 'trashContents', label: t.library.deleteFolderAndContentsLabel, destructive: true, afterDismiss: true,
          onPress: () => confirmTrashContents(folder) },
      ] : []}
      onClose={close}
    />
    <RenameDialog
      visible={target?.stage === 'rename'}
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
    <FolderPickerSheet
      visible={target?.stage === 'move'}
      folders={folders}
      currentFolderId={folder?.parentId ?? null}
      disabledIds={disabledIds}
      onPick={async (parentId) => {
        if (!folder) return;
        try {
          await moveFolder(folder.id, parentId);
          await refresh();
        } catch (error) {
          if (__DEV__) console.warn('[FolderActions] move failed', error);
          Alert.alert(t.library.couldNotMove, hierarchyErrorMessage(error));
        }
      }}
      onClose={close}
    />
  </>;

  return { open, element };
}
