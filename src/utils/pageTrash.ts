import type { NotebookPage, SerializedNotebookData } from '@mathnotes/mobile-ink';
import { BACKGROUND_TYPES, type BackgroundType, type GridSpacing, type LineSpacing } from '../types/note.ts';
import { isGridSpacing, isLineSpacing, isPagePaperType } from './paperSpacing.ts';
import { parseNotePageSize, type NotePageSize } from './pageSize.ts';

/** The note's paper when the page was deleted, to rebuild a note if the original is gone. */
export interface TrashedPagePaper {
  backgroundType: BackgroundType;
  lineSpacing?: LineSpacing;
  gridSpacing?: GridSpacing;
  pageSize?: NotePageSize;
}


/**
 * A deleted page waiting in Trash. The page keeps its ink, text boxes,
 * images and PDF page reference. Its ink is stored self-contained (without
 * document stroke orders), so restoring it into a note that has changed since
 * can never collide with strokes drawn after the deletion.
 */
export interface TrashedPage {
  version: 1;
  id: string;
  noteId: string;
  noteTitle: string;
  /** One-based page number when it was deleted, for the Trash label. */
  pageNumber: number;
  /** Zero-based index it was deleted from. */
  originalIndex: number;
  /** The note's page ids right after the deletion; restore uses them to tell whether the note changed. */
  remainingPageIds: string[];
  trashedAt: string;
  paper: TrashedPagePaper;
  page: NotebookPage;
}

const MAX_TITLE = 500;

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Keeps only what a page needs to come back; previews are regenerated. */
export function trashablePage(page: NotebookPage, inkPayload: string): NotebookPage {
  return {
    id: page.id,
    title: page.title,
    rotation: page.rotation ?? 0,
    data: inkPayload,
    ...(page.textBoxes?.length ? { textBoxes: page.textBoxes } : {}),
    ...(page.insertedElements?.length ? { insertedElements: page.insertedElements } : {}),
    ...(page.pageType ? { pageType: page.pageType } : {}),
    ...(isPagePaperType(page.paperType) ? { paperType: page.paperType } : {}),
    ...(typeof page.pdfPageNumber === 'number' ? { pdfPageNumber: page.pdfPageNumber } : {}),
  };
}

export function createTrashedPage(options: {
  id: string;
  noteId: string;
  noteTitle: string;
  pages: readonly NotebookPage[];
  index: number;
  inkPayload: string;
  trashedAt: string;
  paper: TrashedPagePaper;
}): TrashedPage {
  const { pages, index } = options;
  const page = pages[index];
  if (!page) throw new Error('The page to delete does not exist');
  return {
    version: 1,
    id: options.id,
    noteId: options.noteId,
    noteTitle: options.noteTitle,
    pageNumber: index + 1,
    originalIndex: index,
    remainingPageIds: pages.filter((_, i) => i !== index).map(item => item.id),
    trashedAt: options.trashedAt,
    paper: options.paper,
    page: trashablePage(page, options.inkPayload),
  };
}

/** Validates a stored entry. Returns null for anything that cannot be restored safely. */
export function parseTrashedPage(raw: string): TrashedPage | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== 'object') return null;
  const entry = value as Record<string, unknown>;
  const page = entry.page as Record<string, unknown> | undefined;
  if (entry.version !== 1 || !isString(entry.id) || !entry.id || !isString(entry.noteId) || !entry.noteId
    || !isString(entry.noteTitle) || !isIndex(entry.originalIndex) || !isIndex(entry.pageNumber)
    || !Array.isArray(entry.remainingPageIds) || !entry.remainingPageIds.every(isString)
    || !isString(entry.trashedAt) || !Number.isFinite(Date.parse(entry.trashedAt))
    || !page || typeof page !== 'object' || !isString(page.id) || !page.id || !isString(page.data)) {
    return null;
  }
  const paperValue = (entry.paper ?? {}) as Record<string, unknown>;
  const pageSize = parseNotePageSize(paperValue.pageSize);
  const paper: TrashedPagePaper = {
    backgroundType: isString(paperValue.backgroundType) && (BACKGROUND_TYPES as readonly string[]).includes(paperValue.backgroundType)
      ? paperValue.backgroundType as BackgroundType : 'plain',
    ...(isLineSpacing(paperValue.lineSpacing) ? { lineSpacing: paperValue.lineSpacing } : {}),
    ...(isGridSpacing(paperValue.gridSpacing) ? { gridSpacing: paperValue.gridSpacing } : {}),
    ...(pageSize ? { pageSize } : {}),
  };
  return {
    version: 1,
    id: entry.id,
    noteId: entry.noteId,
    noteTitle: entry.noteTitle.slice(0, MAX_TITLE),
    pageNumber: entry.pageNumber,
    originalIndex: entry.originalIndex,
    remainingPageIds: entry.remainingPageIds,
    trashedAt: entry.trashedAt,
    paper,
    page: page as unknown as NotebookPage,
  };
}

/**
 * Where a restored page goes: back at its original index when the note's
 * pages are exactly as the deletion left them, otherwise at the end.
 */
export function restoreIndex(entry: Pick<TrashedPage, 'originalIndex' | 'remainingPageIds'>, currentPageIds: readonly string[]): number {
  const unchanged = currentPageIds.length === entry.remainingPageIds.length
    && currentPageIds.every((id, index) => id === entry.remainingPageIds[index]);
  return unchanged ? Math.min(entry.originalIndex, currentPageIds.length) : currentPageIds.length;
}

/** The note body with the page put back; a page id already in use gets a fresh one. */
export function withPageRestored(
  data: SerializedNotebookData,
  entry: TrashedPage,
  freshPageId: () => string,
): { data: SerializedNotebookData; index: number } {
  const ids = data.pages.map(page => page.id);
  const index = restoreIndex(entry, ids);
  const page: NotebookPage = ids.includes(entry.page.id) ? { ...entry.page, id: freshPageId() } : entry.page;
  const pages = [...data.pages.slice(0, index), page, ...data.pages.slice(index)];
  return { data: { ...data, pages }, index };
}

/** Newest first, so the page just deleted is at the top of Trash. */
export function sortTrashedPages(entries: readonly TrashedPage[]): TrashedPage[] {
  return [...entries].sort((a, b) => Date.parse(b.trashedAt) - Date.parse(a.trashedAt));
}

/**
 * The page as a note of its own, for when its note no longer exists. A PDF
 * page loses its background (the PDF went with the note) but keeps its ink,
 * text and images on a plain page of the same size.
 */
export function standaloneRestore(entry: TrashedPage): { paper: TrashedPagePaper; data: SerializedNotebookData } {
  const { pageType: _pageType, pdfPageNumber: _pdfPage, ...page } = entry.page;
  const fromPdf = entry.paper.backgroundType === 'pdf' || entry.page.pageType === 'pdf';
  // A page added on paper of its own keeps it, with the spacing the note gave it.
  const paper: TrashedPagePaper = fromPdf ? { ...entry.paper, backgroundType: 'plain' } : entry.paper;
  return { paper, data: { version: '1.0', pages: [fromPdf ? page : entry.page] } };
}
