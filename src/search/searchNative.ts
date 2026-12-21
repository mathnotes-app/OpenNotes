import { NativeModules, Platform } from 'react-native';
import type { InkTextBox } from '@mathnotes/mobile-ink';
import { readNativePdfPage, readNativeWords, type NativePdfPage, type NativeWord } from './pageGeometry';

/**
 * The app's on-device search module (ios/OpenNotes/NoteSearchModule.swift,
 * android/.../search/NoteSearchModule.kt). Vision and PDFKit on iOS, bundled
 * PP-OCRv5 models and PdfBox on Android; nothing leaves the device.
 */
interface NoteSearchNativeModule {
  recognizerId(): Promise<string>;
  recognizeImage(source: string): Promise<unknown>;
  pdfPageWords(fileUri: string, pageNumber: number): Promise<unknown>;
  layoutTextWords(boxes: Array<{ text: string; fontSize: number; width: number }>): Promise<unknown>;
  copyImage(source: string): Promise<void>;
  copyText(text: string): Promise<void>;
  /** iOS only: Android declares the exclusion in res/xml backup rules. */
  excludeFromBackup?(path: string): Promise<void>;
}

const native = NativeModules.NoteSearchModule as NoteSearchNativeModule | undefined;

function module(): NoteSearchNativeModule {
  if (!native) throw new Error('NoteSearchModule is not linked into this build');
  return native;
}

export function isSearchAvailable(): boolean {
  return Boolean(native);
}

export async function recognizerId(): Promise<string> {
  const id = await module().recognizerId();
  if (typeof id !== 'string' || !id) throw new Error('Recognizer returned no identifier');
  return id;
}

/** Words in an image (data URI or file URI), boxes normalized to the image. */
export async function recognizeImage(source: string): Promise<NativeWord[]> {
  return readNativeWords(await module().recognizeImage(source));
}

/** A PDF page's text layer, boxes normalized to the page as the editor draws it. */
export async function pdfPageWords(fileUri: string, pageNumber: number): Promise<NativePdfPage> {
  return readNativePdfPage(await module().pdfPageWords(fileUri, pageNumber));
}

/** The editor's text box font size when a box has none. */
const DEFAULT_TEXT_BOX_FONT_SIZE = 18;

/**
 * Word boxes of the text boxes that have text, as the editor lays them out,
 * relative to each box.
 */
export async function layoutTextBoxes<Box extends InkTextBox>(boxes: Box[]): Promise<Array<{ box: Box; words: NativeWord[] }>> {
  const withText = boxes.filter(box => box.content?.trim());
  if (!withText.length) return [];
  const result = await module().layoutTextWords(withText.map(box => ({
    text: box.content, fontSize: box.fontSize ?? DEFAULT_TEXT_BOX_FONT_SIZE, width: box.width,
  })));
  if (!Array.isArray(result) || result.length !== withText.length) throw new Error('Text layout returned the wrong box count');
  return withText.map((box, index) => ({ box, words: readNativeWords(result[index]) }));
}

export function copyImageToClipboard(source: string): Promise<void> {
  return module().copyImage(source);
}

export function copyTextToClipboard(text: string): Promise<void> {
  return module().copyText(text);
}

export async function excludeFromBackup(path: string): Promise<void> {
  if (Platform.OS !== 'ios') return;
  const search = module();
  if (!search.excludeFromBackup) throw new Error('NoteSearchModule cannot exclude files from backup');
  await search.excludeFromBackup(path);
}
