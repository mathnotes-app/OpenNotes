import { PixelRatio } from 'react-native';
import { composeDocument, type NotebookPage } from '@mathnotes/mobile-ink';
import { t } from '../../i18n';
import type { NoteMetadata } from '../../types/note';
import { trashedPageId } from '../../utils/id';
import { createTrashedPage, type TrashedPage } from '../../utils/pageTrash';

/**
 * The Trash entry for one page of an open note. Its ink is re-encoded as a
 * self-contained single-page payload so it restores without colliding with
 * the stroke order of the note it returns to.
 */
export async function trashedPageEntry(
  note: NoteMetadata, pages: NotebookPage[], index: number, pageHeight: number,
): Promise<TrashedPage> {
  const page = pages[index];
  if (!page) throw new Error('The page to delete does not exist');
  return createTrashedPage({
    id: trashedPageId(),
    noteId: note.id,
    noteTitle: note.title || t.common.untitled,
    pages,
    index,
    inkPayload: await composeDocument([page.data ?? '{"pages":{}}'], pageHeight * PixelRatio.get()),
    trashedAt: new Date().toISOString(),
    paper: {
      backgroundType: note.backgroundType ?? 'plain',
      ...(note.lineSpacing ? { lineSpacing: note.lineSpacing } : {}),
      ...(note.pageSize ? { pageSize: note.pageSize } : {}),
    },
  });
}
