// Pure: loaded by `node --test`.
import type { InsertedElement, NotebookPage, SerializedNotebookData } from '@mathnotes/mobile-ink';

export interface ImportedImage { uri: string; width: number; height: number }

const PAGE_MARGIN = 40;

/** Largest frame with the image's aspect ratio that fits inside the page margins, centered. */
export function fitImageOnPage(width: number, height: number, pageWidth: number, pageHeight: number) {
  const aspect = width > 0 && height > 0 ? width / height : 4 / 3;
  const maxW = pageWidth - PAGE_MARGIN * 2;
  const maxH = pageHeight - PAGE_MARGIN * 2;
  const w = Math.min(maxW, maxH * aspect);
  const h = w / aspect;
  return { x: (pageWidth - w) / 2, y: (pageHeight - h) / 2, width: w, height: h, aspectRatio: aspect };
}

/** A notebook with one image per page, in the order given. */
export function imagesNotebook(
  images: readonly ImportedImage[],
  pageWidth: number,
  pageHeight: number,
  makeId: () => string,
  nowIso: string,
): SerializedNotebookData {
  if (images.length === 0) throw new Error('No images to import');
  const pages: NotebookPage[] = images.map((image, index) => {
    const frame = fitImageOnPage(image.width, image.height, pageWidth, pageHeight);
    const element: InsertedElement = {
      id: makeId(), type: 'image', ...frame, rotation: 0, zIndex: 1,
      sourceUri: image.uri, createdAt: nowIso, updatedAt: nowIso,
    };
    return {
      id: `page-${index + 1}-${makeId()}`, title: `Page ${index + 1}`, data: '{"pages":{}}', rotation: 0,
      textBoxes: [], insertedElements: [element],
    };
  });
  return { version: '1.0', pages, originalCanvasWidth: pageWidth };
}

const PDF = /\.pdf$/i;
const IMAGE = /\.(png|jpe?g|heic|heif|gif|webp|tiff?|bmp)$/i;

export type ImportKind = 'pdf' | 'image' | 'unsupported';

export function importKind(name: string | undefined, mimeType: string | null | undefined): ImportKind {
  if (mimeType === 'application/pdf' || PDF.test(name ?? '')) return 'pdf';
  if (mimeType?.startsWith('image/') || IMAGE.test(name ?? '')) return 'image';
  return 'unsupported';
}

export function titleFromFilename(name: string | undefined): string {
  return (name ?? '').replace(/\.[a-z0-9]{2,5}$/i, '').trim();
}
