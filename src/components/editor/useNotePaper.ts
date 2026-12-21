import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { NotebookPage } from '@mathnotes/mobile-ink';
import type { NoteGridSpacingControl, NoteLineSpacingControl } from '../../notebookTools/NoteSettingsRows';
import { setNoteGridSpacing, setNoteLineSpacing } from '../../services/notesRepo';
import { t } from '../../i18n';
import type { NoteMetadata } from '../../types/note';
import {
  hasGridSpacing, notePaper, pageBackgroundType, pagePaper, paperBackgroundType, resolveGridSpacing, resolveLineSpacing,
} from '../../utils/paperSpacing';

interface Options {
  id: string;
  metadata: NoteMetadata | null;
  pages: NotebookPage[];
  onChanged: (metadata: NoteMetadata) => void;
  isMounted: () => boolean;
}

/** The open note's paper: what each page is drawn on, and the spacing choices its menu offers. */
export function useNotePaper({ id, metadata, pages, onChanged, isMounted }: Options) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const { backgroundType, lineSpacing, gridSpacing, pageSize } = metadata ?? {};
  // Rebuilt only when the paper itself changes, so saves and renames do not redraw every page.
  const paper = useMemo(() => notePaper({ backgroundType, lineSpacing, gridSpacing, pageSize }),
    [backgroundType, lineSpacing, gridSpacing, pageSize]);
  const pageBackground = useCallback((page: NotebookPage) => pageBackgroundType(paper, page), [paper]);

  const update = useCallback(async (save: () => Promise<NoteMetadata | null>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const next = await save();
      if (!next) throw new Error('Note not found');
      if (isMounted()) onChanged(next);
    } catch (error) {
      if (__DEV__) console.warn('[useNotePaper] spacing update failed', error);
      Alert.alert(t.editor.statusError, t.common.pleaseTryAgain);
    } finally {
      busyRef.current = false;
      if (isMounted()) setBusy(false);
    }
  }, [isMounted, onChanged]);

  // Each spacing is offered when the note has paper it applies to, on any page.
  const papers = useMemo(() => new Set([paper.backgroundType, ...pages.map(page => pagePaper(paper, page))]), [pages, paper]);
  const lineSpacingControl: NoteLineSpacingControl | undefined = metadata && papers.has('lined') ? {
    value: resolveLineSpacing(paper.lineSpacing), busy, onChange: value => void update(() => setNoteLineSpacing(id, value)),
  } : undefined;
  const gridSpacingControl: NoteGridSpacingControl | undefined = metadata && [...papers].some(hasGridSpacing) ? {
    value: resolveGridSpacing(paper), busy, onChange: value => void update(() => setNoteGridSpacing(id, value)),
  } : undefined;

  return { paper, background: paperBackgroundType(paper), pageBackground, lineSpacingControl, gridSpacingControl };
}
