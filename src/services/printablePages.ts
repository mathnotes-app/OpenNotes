// Turns rendered page rasters and the notebook's inserted images into the
// printable pages both PDF printers draw (pdfExportHtml.ts, nativeRasterPdf.ts).
import * as FileSystem from 'expo-file-system/legacy';
import type { indexAssetsByPage } from '../utils/continuousAssets';
import type { PrintablePage } from './printLayers';

/** A page as the native renderer returns it: the background, and ink split around overlays. */
export type RenderedPage = { background: string; ink?: string; inkGroups?: (string | null)[]; boundaries?: number[] };

function mimeTypeForImage(uri: string): string {
  const extension = uri.match(/\.([a-z0-9]+)(?:[?#]|$)/i)?.[1]?.toLowerCase();
  switch (extension) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'gif':
      return 'image/gif';
    case 'webp':
      return 'image/webp';
    case 'heic':
      return 'image/heic';
    case 'heif':
      return 'image/heif';
    default:
      throw new Error('Unsupported inserted image format');
  }
}

async function embedInsertedImage(uri: string): Promise<string> {
  if (/^data:image\/(?:png|jpeg|gif|webp|heic|heif);base64,[A-Za-z0-9+/=]+$/.test(uri)) {
    return uri;
  }
  if (!uri.startsWith('file://')) {
    throw new Error('Inserted image is not stored in a readable file');
  }
  const mimeType = mimeTypeForImage(uri);
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  if (!base64) throw new Error('Inserted image file is empty');
  return 'data:' + mimeType + ';base64,' + base64;
}

/** Pages with their rasters and inserted images ready to print, images embedded as data URIs. */
export async function preparePrintablePages(
  indexedAssets: ReturnType<typeof indexAssetsByPage>,
  rasters: RenderedPage[],
  pageIndexes: number[],
): Promise<PrintablePage[]> {
  const cachedImages = new Map<string, string>();
  const pages: PrintablePage[] = [];
  for (let index = 0; index < pageIndexes.length; index += 1) {
    const page = indexedAssets[pageIndexes[index]];
    const images: PrintablePage['images'] = [];
    for (const element of page.insertedElements ?? []) {
      const sourceUri = element.sourceUri ?? element.renderedImageUri;
      if (!sourceUri) {
        if (element.type === 'image') throw new Error('Inserted image has no source');
        continue;
      }
      let dataUri = cachedImages.get(sourceUri);
      if (!dataUri) {
        dataUri = await embedInsertedImage(sourceUri);
        cachedImages.set(sourceUri, dataUri);
      }
      images.push({ element, dataUri });
    }
    pages.push({
      rasterUri: rasters[index].background,
      inkUri: rasters[index].ink,
      inkGroups: rasters[index].inkGroups,
      layerBoundaries: rasters[index].boundaries,
      images,
      textBoxes: page.textBoxes ?? [],
    });
  }
  return pages;
}
