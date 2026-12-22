import { useCallback, useRef, useState } from 'react';
import { Alert, PixelRatio } from 'react-native';
import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import { saveNoteBody, setNotePageSize } from '../../services/notesRepo';
import { t } from '../../i18n';
import type { NoteMetadata } from '../../types/note';
import { pageId } from '../../utils/id';
import { PAPER_SIZES, canChangePageSize, pageLayout, resolvePageSize, samePageSize, type PaperSizeKind } from '../../utils/pageSize';
import { resolveGridSpacing } from '../../utils/paperSpacing';
import { pageNumberList, planPageResize, type PageResizePlan } from '../../utils/pageResize';

interface Options {
  id: string;
  metadata: NoteMetadata | null;
  /** Saves pending edits; false when the save failed. */
  flush: () => Promise<boolean>;
  /** The saved document with every page's text boxes and images. */
  readDocument: () => Promise<SerializedNotebookData>;
  /** Shows the note with its new paper: remounts the canvas at the new page height. */
  apply: (metadata: NoteMetadata, data: SerializedNotebookData) => void;
  isMounted: () => boolean;
}

function confirmOverflow(plan: PageResizePlan): Promise<boolean> {
  const pages = pageNumberList(plan.overflowPages);
  return new Promise(resolve => {
    Alert.alert(
      t.paper.shrinkTitle,
      plan.appendPage ? t.paper.shrinkBodyAddsPage(pages) : t.paper.shrinkBody(pages),
      [
        { text: t.common.cancel, style: 'cancel', onPress: () => resolve(false) },
        { text: t.paper.shrinkConfirm, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Changes an open note's paper. Pages keep their content page-local, so only
 * a shorter page can push content past its bottom edge: the user is told
 * which pages, the content continues onto the next page, and a blank page is
 * appended when the last page overflows. Nothing is clipped or dropped.
 */
export function useNotePageSize({ id, metadata, flush, readDocument, apply, isMounted }: Options) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const change = useCallback(async (kind: PaperSizeKind) => {
    if (busyRef.current || !metadata || !canChangePageSize(metadata.backgroundType)) return;
    const previous = resolvePageSize(metadata.pageSize);
    const next = PAPER_SIZES[kind];
    if (samePageSize(previous, next)) return;
    busyRef.current = true;
    setBusy(true);
    let metadataChanged = false;
    try {
      if (!await flush()) throw new Error('Pending edits could not be saved');
      const data = await readDocument();
      const plan = planPageResize(data.pages, pageLayout(next).height, PixelRatio.get());
      if (plan.overflowPages.length && !await confirmOverflow(plan)) return;
      const lastPage = data.pages[data.pages.length - 1];
      const pages = plan.appendPage
        ? [...data.pages, { id: pageId(), title: `Page ${data.pages.length + 1}`, data: '{"pages":{}}', rotation: 0,
          // The added page continues the last one, so it stays on the same paper.
          ...(lastPage?.paperType ? { paperType: lastPage.paperType } : {}) }]
        : data.pages;
      const nextData: SerializedNotebookData = { ...data, pages };
      const updated = await setNotePageSize(id, next, resolveGridSpacing(metadata));
      if (!updated) throw new Error('Note not found');
      metadataChanged = true;
      if (plan.appendPage && !(await saveNoteBody(id, nextData)).ok) throw new Error('Note body could not be saved');
      if (isMounted()) apply(updated, nextData);
    } catch (error) {
      console.warn('[useNotePageSize] page size change failed', error);
      if (metadataChanged) {
        await setNotePageSize(id, previous).catch(revertError =>
          console.warn('[useNotePageSize] could not restore the previous page size', revertError));
      }
      Alert.alert(t.editor.statusError, t.paper.changeFailed);
    } finally {
      busyRef.current = false;
      if (isMounted()) setBusy(false);
    }
  }, [apply, flush, id, isMounted, metadata, readDocument]);

  return { busy, change };
}
