import { NativeModules } from 'react-native';
import type { RasterPdfNative } from './nativeRasterPdf';

/** The app's own native PDF helpers (ios/OpenNotes and android PDFUtilsModule). */
export type PDFUtilsModuleType = {
  exportWriteProgress?: (job: string) => Promise<number>;
  exportBookPages?: (source: string, count: number, indices: number[], replacements: string | null, job: string) => Promise<string | null>;
  shareNotebookPdf?: (fileUri: string, title: string) => Promise<void>;
  getPageCount?: (filePath: string) => Promise<number>;
  /** Media box of every page, in PDF points. */
  getPageSizes?: (filePath: string) => Promise<{ width: number; height: number }[]>;
  copySecurityScopedFileToTmp?: (sourceUrl: string) => Promise<string>;
  /** Android: the provider's display name for a content:// document. */
  getDisplayName?: (sourceUrl: string) => Promise<string | null>;
  mergePdfFiles?: (fileUris: string[]) => Promise<string>;
  preparePdfForRendering?: (fileUri: string) => Promise<string>;
  readImageForThumbnail?: (fileUri: string) => Promise<string>;
} & Partial<RasterPdfNative>;

export const PDFUtilsModule = NativeModules.PDFUtilsModule as PDFUtilsModuleType | undefined;

export async function resolvePdfRenderUri(uri: string | null | undefined): Promise<string | undefined> {
  if (!uri) return undefined;
  return PDFUtilsModule?.preparePdfForRendering?.(uri) ?? uri;
}
