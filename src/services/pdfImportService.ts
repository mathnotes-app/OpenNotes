import { PDFUtilsModule } from './pdfUtilsModule';
import {
  createNote,
  deleteNote,
  renameNote,
  saveNoteBody,
  setNoteBackground,
} from './notesRepo';
import {
  createPdfNotebookData,
  importPdfFromUri,
  importPickedDocument,
  type PickedDocument,
  type PickedPdfResult,
} from './pdfStorage';
import type { NoteMetadata } from '../types/note';
import { recordSuccessfulNoteSave } from './lifecycleService';

interface PdfNoteOptions {
  folderId?: string | null;
  title?: string;
}

/** One picked PDF, photo or text file becomes a note. */
export async function createPdfNoteFromDocument(
  document: PickedDocument,
  options: PdfNoteOptions = {},
): Promise<NoteMetadata | null> {
  return createPdfNote(async (noteId) => importPickedDocument(noteId, document), options);
}

export async function createPdfNoteFromUri(
  sourceUri: string,
  options: PdfNoteOptions = {},
): Promise<NoteMetadata | null> {
  const fallbackName = await providerDisplayName(sourceUri) || filenameFromUri(sourceUri) || 'Imported PDF';
  return createPdfNote(
    async (noteId) => importPdfFromUri(noteId, sourceUri, fallbackName),
    options,
  );
}

async function createPdfNote(
  importSource: (noteId: string) => Promise<PickedPdfResult | null>,
  options: PdfNoteOptions,
): Promise<NoteMetadata | null> {
  const initialTitle = cleanTitle(options.title) || 'Imported PDF';
  const meta = await createNote({
    folderId: options.folderId ?? null,
    title: initialTitle,
    backgroundType: 'plain',
  });

  try {
    const result = await importSource(meta.id);
    if (!result) {
      await deleteNote(meta.id);
      return null;
    }

    const title = cleanTitle(options.title) || cleanTitle(result.name.replace(/\.pdf$/i, ''));
    await setNoteBackground(meta.id, 'pdf', result.uri, result.pageSize);
    const body = createPdfNotebookData(result.pageCount);
    const saveResult = await saveNoteBody(meta.id, body);
    if (!saveResult.ok) {
      throw new Error('Imported PDF note body could not be saved.');
    }
    const finalMetadata = title
      ? await renameNote(meta.id, title)
      : saveResult.metadata;
    await recordSuccessfulNoteSave(meta.id);
    return finalMetadata;
  } catch (error) {
    await deleteNote(meta.id).catch(() => {});
    throw error;
  }
}

function cleanTitle(value: string | undefined): string {
  return value?.trim() ?? '';
}

/** Content URIs rarely end in the file name, so ask the document provider. */
async function providerDisplayName(uri: string): Promise<string> {
  if (!uri.startsWith('content://') || !PDFUtilsModule?.getDisplayName) return '';
  try {
    return (await PDFUtilsModule.getDisplayName(uri)) ?? '';
  } catch (error) {
    if (__DEV__) console.warn('[pdfImportService] could not read the document name', error);
    return '';
  }
}

function filenameFromUri(uri: string): string {
  const withoutFragment = uri.split('#')[0];
  const withoutQuery = withoutFragment.split('?')[0];
  const last = withoutQuery.split('/').filter(Boolean).pop();
  return last ? decodeURIComponent(last) : '';
}
