import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'react-native';
import { t } from '../i18n';
import type { NoteMetadata } from '../types/note';
import { insertedElementId } from '../utils/id';
import { imagesNotebook, importKind, titleFromFilename, type ImportedImage } from '../utils/importLayout';
import { recordSuccessfulNoteSave } from './lifecycleService';
import { NOTE_PAGE_HEIGHT, NOTE_PAGE_WIDTH } from './pdfExportHtml';
import { copyImageFileToNote } from './imageInsertStorage';
import { createNote, purgeNote, saveNoteBody } from './notesRepo';
import { createPdfNoteFromUri } from './pdfImportService';

export interface ImportOutcome {
  notes: NoteMetadata[];
  /** Files that could not be imported (unsupported or unreadable). */
  failed: string[];
}

function imageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise(resolve => {
    Image.getSize(uri, (width, height) => resolve({ width, height }), () => resolve({ width: 0, height: 0 }));
  });
}

/**
 * Imports notes exported from other apps. GoodNotes, Notability, OneNote,
 * Apple Notes and others all export PDF: each PDF becomes its own note.
 * Images picked together become one note with one image per page.
 */
export async function importFromFiles(folderId: string | null): Promise<ImportOutcome | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/*'],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled || !result.assets?.length) return null;

  const notes: NoteMetadata[] = [];
  const failed: string[] = [];
  const images = result.assets.filter(asset => importKind(asset.name, asset.mimeType) === 'image');
  for (const asset of result.assets) {
    const kind = importKind(asset.name, asset.mimeType);
    if (kind === 'image') continue;
    if (kind === 'unsupported') { failed.push(asset.name); continue; }
    try {
      const note = await createPdfNoteFromUri(asset.uri, { folderId, title: titleFromFilename(asset.name) });
      if (note) notes.push(note); else failed.push(asset.name);
    } catch (error) {
      if (__DEV__) console.warn('[importService] PDF import failed', asset.name, error);
      failed.push(asset.name);
    }
  }

  if (images.length > 0) {
    const title = images.length === 1 ? titleFromFilename(images[0].name) : t.library.importedImages;
    const meta = await createNote({ folderId, title: title || t.library.importedImages, backgroundType: 'plain' });
    try {
      const copied: ImportedImage[] = [];
      for (const asset of images) {
        try {
          copied.push(await copyImageFileToNote(meta.id, asset.uri, asset.mimeType, await imageSize(asset.uri)));
        } catch (error) {
          if (__DEV__) console.warn('[importService] image import failed', asset.name, error);
          failed.push(asset.name);
        }
      }
      if (copied.length === 0) throw new Error('No image could be imported');
      const body = imagesNotebook(copied, NOTE_PAGE_WIDTH, NOTE_PAGE_HEIGHT, insertedElementId, new Date().toISOString());
      const saved = await saveNoteBody(meta.id, body);
      if (!saved.ok) throw new Error('Imported image note could not be saved');
      await recordSuccessfulNoteSave(meta.id);
      notes.push(saved.metadata ?? meta);
    } catch (error) {
      if (__DEV__) console.warn('[importService] image note failed', error);
      await purgeNote(meta.id).catch(() => {});
    }
  }
  return { notes, failed };
}
