import type { ExportProgress } from './exportProgress';
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { PixelRatio, Platform } from 'react-native';
import { batchExportPages, projectDocumentPages, splitProjectedPageByLayers, supportsVectorPdfExport, type SerializedNotebookData } from '@mathnotes/mobile-ink';
import { buildPdfHtml, type PrintablePage } from './pdfExportHtml';
import { PDFUtilsModule, resolvePdfRenderUri } from './pdfUtilsModule';
import { indexAssetsByPage } from '../utils/continuousAssets';
import { overlayLayerBoundaries } from '../utils/visualLayerOrder';
import { pageBackgroundType } from '../utils/paperSpacing';
import { exportVectorNotebook } from './vectorNotebookExport';
import {
  LEGACY_PAGE_SIZE, groupPrintPasses, pageLayout, pdfSourceSheet,
  type NotePageSize, type PageLayout, type SheetSize,
} from '../utils/pageSize';

const EXPORT_SCALE = 1.0;
const DEFAULT_NATIVE_BATCH_SIZE = 8;
const NATIVE_BATCH_PAUSE_MS = 16;
// Pages rendered, embedded as base64 and printed per pass. Each page raster
// is several MB of base64 in the JS heap, so printing a whole notebook in
// one HTML document exhausted Hermes memory on long notebooks. Printing in
// fixed-size passes and merging the PDFs natively keeps memory bounded.
const PRINT_PASS_PAGES = 8;

export interface ExportOptions {
  data: SerializedNotebookData;
  pdfBackgroundUri?: string | null;
  backgroundType?: string;
  filename: string;
  pageIndexes?: number[];
  progress?: ExportProgress;
  /** The note's paper; missing means US Letter, the size of notes saved before page sizes. */
  pageSize?: NotePageSize;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getPdfPageIndex(
  page: SerializedNotebookData['pages'][number],
  pageIndex: number,
): number {
  return typeof page.pdfPageNumber === 'number' && page.pdfPageNumber > 0
    ? page.pdfPageNumber - 1
    : pageIndex;
}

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

async function preparePrintablePages(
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

type RenderedPage = { background: string; ink?: string; inkGroups?: (string | null)[]; boundaries?: number[] };

async function renderNativePagesInChunks(options: {
  data: SerializedNotebookData;
  pageIndexes: number[];
  exportWidth: number;
  exportHeight: number;
  pdfBackgroundUri?: string | null;
  backgroundType?: string;
  batchSize: number;
  layerBoundaries: Map<number, number[]>;
}): Promise<Map<number, RenderedPage>> {
  const {
    data,
    pageIndexes,
    exportWidth,
    exportHeight,
    pdfBackgroundUri,
    backgroundType,
    batchSize,
    layerBoundaries,
  } = options;
  const rendered = new Map<number, RenderedPage>();

  for (let start = 0; start < pageIndexes.length; start += batchSize) {
    const chunkPageIndexes = pageIndexes.slice(start, start + batchSize);
    const chunkPages = chunkPageIndexes.map((pageIndex) => data.pages[pageIndex]);
    const inkPayloads = await projectDocumentPages(
      // `||`: an empty string is no ink too, and the native codec rejects it.
      data.pages.map(page => page.data || '{"pages":{}}'),
      exportHeight,
      chunkPageIndexes,
    );
    const pngUris = await batchExportPages(
      inkPayloads.map((payload, offset) => layerBoundaries.has(chunkPageIndexes[offset]) ? '{"pages":{}}' : payload),
      chunkPages.map((p) => pageBackgroundType(backgroundType, p?.pageType, p?.pdfPageNumber)),
      exportWidth,
      exportHeight,
      EXPORT_SCALE,
      pdfBackgroundUri ?? undefined,
      chunkPages.map((page, offset) =>
        getPdfPageIndex(page, chunkPageIndexes[offset]),
      ),
    );

    const overlayOffsets = chunkPageIndexes.map((index, offset) => layerBoundaries.has(index) ? offset : -1)
      .filter(offset => offset >= 0);
    const inkUris = Platform.OS !== 'ios' && overlayOffsets.length ? await batchExportPages(
      overlayOffsets.map(offset => inkPayloads[offset]),
      overlayOffsets.map(() => 'pdf'),
      exportWidth, exportHeight, EXPORT_SCALE, undefined,
      overlayOffsets.map(offset => getPdfPageIndex(chunkPages[offset], chunkPageIndexes[offset])),
    ) : [];
    const inkByOffset = new Map(overlayOffsets.map((offset, index) => [offset, inkUris[index]]));
    const groupedInk = new Map<number, (string | null)[]>();
    if (Platform.OS === 'ios') {
      for (const offset of overlayOffsets) {
        const boundaries = layerBoundaries.get(chunkPageIndexes[offset])!;
        const groups = await splitProjectedPageByLayers(inkPayloads[offset], boundaries);
        if (groups.length !== boundaries.length + 1) throw new Error('Native export returned an invalid layer count');
        const result: (string | null)[] = groups.map(() => null);
        const nonempty = groups.map((payload, index) => ({ payload, index }))
          .filter(({payload}) => Object.keys(JSON.parse(payload).pages ?? {}).length > 0);
        for (let first = 0; first < nonempty.length; first += batchSize) {
          const group = nonempty.slice(first, first + batchSize);
          const uris = await batchExportPages(group.map(item => item.payload), group.map(() => 'pdf'),
            exportWidth, exportHeight, EXPORT_SCALE, undefined,
            group.map(() => getPdfPageIndex(chunkPages[offset], chunkPageIndexes[offset])));
          for (let i = 0; i < group.length; i++) {
            if (!uris[i]) throw new Error(`Native export omitted ink for page ${chunkPageIndexes[offset] + 1}`);
            result[group[i].index] = uris[i];
          }
        }
        groupedInk.set(offset, result);
      }
    }

    for (let offset = 0; offset < chunkPageIndexes.length; offset += 1) {
      const uri = pngUris[offset];
      if (typeof uri === 'string' && uri.length > 0) {
        const ink = inkByOffset.get(offset);
        if (Platform.OS !== 'ios' && layerBoundaries.has(chunkPageIndexes[offset]) && !ink) {
          throw new Error(`Native export omitted ink for page ${chunkPageIndexes[offset] + 1}`);
        }
        rendered.set(chunkPageIndexes[offset], { background: uri, ink, inkGroups: groupedInk.get(offset),
          boundaries: layerBoundaries.get(chunkPageIndexes[offset]) });
      }
    }

    if (start + batchSize < pageIndexes.length) {
      await delay(NATIVE_BATCH_PAUSE_MS);
    }
  }

  return rendered;
}

async function collectExportImages(options: {
  data: SerializedNotebookData;
  pageIndexes: number[];
  exportWidth: number;
  exportHeight: number;
  pdfBackgroundUri?: string | null;
  backgroundType?: string;
  layerBoundaries: Map<number, number[]>;
}): Promise<RenderedPage[]> {
  const { data, pageIndexes, exportWidth, exportHeight, pdfBackgroundUri, backgroundType, layerBoundaries } = options;
  // Saved thumbnails may omit ink owned by a neighboring page. Always render
  // the canonical document, in bounded batches, for the exported PDF.
  const rendered = await renderNativePagesInChunks({
    data, pageIndexes, exportWidth, exportHeight, pdfBackgroundUri, backgroundType, layerBoundaries,
    batchSize: DEFAULT_NATIVE_BATCH_SIZE,
  });
  return pageIndexes.map(index => {
    const uri = rendered.get(index);
    if (!uri) throw new Error(`Native export omitted page ${index + 1}`);
    return uri;
  });
}

/**
 * The sheet each selected page prints on: the note's paper for blank pages,
 * and the source page's own size for imported PDF pages.
 */
async function printSheets(
  data: SerializedNotebookData,
  selected: number[],
  backgroundType: string | undefined,
  pdfUri: string | null | undefined,
  pageSize: NotePageSize,
  layout: PageLayout,
): Promise<SheetSize[]> {
  const paper = { width: pageSize.widthPt, height: pageSize.heightPt };
  const isPdf = selected.map(index => {
    const page = data.pages[index];
    return pageBackgroundType(backgroundType, page.pageType, page.pdfPageNumber) === 'pdf';
  });
  if (!pdfUri || !isPdf.some(Boolean)) return selected.map(() => paper);
  const readSizes = PDFUtilsModule?.getPageSizes;
  if (!readSizes) throw new Error('PDF page sizes are unavailable on this device');
  const sources = await readSizes(pdfUri);
  return selected.map((index, position) => {
    if (!isPdf[position]) return paper;
    const source = sources[getPdfPageIndex(data.pages[index], index)];
    if (!source || !isPositiveFinite(source.width) || !isPositiveFinite(source.height)) {
      throw new Error(`PDF page ${index + 1} has no readable size`);
    }
    return pdfSourceSheet(layout, source);
  });
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

async function mergePrintedPasses(passUris: string[]): Promise<string> {
  if (passUris.length === 1) return passUris[0];
  const merge = PDFUtilsModule?.mergePdfFiles;
  if (!merge) throw new Error('PDF merging is unavailable on this device');
  return merge(passUris);
}

async function deleteFiles(uris: string[]): Promise<void> {
  await Promise.all(
    uris.map((uri) =>
      FileSystem.deleteAsync(uri, { idempotent: true }).catch((error: unknown) => {
        if (__DEV__) console.warn('[exportService] could not delete export pass', uri, error);
      }),
    ),
  );
}

/**
 * Shares under "<filename>.pdf" so the saved file is named after the note,
 * not after the temporary export. Android names the shared file from its path.
 */
async function sharePdf(uri: string, filename: string): Promise<void> {
  // Without a share target (tests, restricted devices) the file stays with the caller.
  if (!(await Sharing.isAvailableAsync())) return;
  const directory = `${FileSystem.cacheDirectory ?? ''}share-${Date.now()}/`;
  const named = `${directory}${filename || 'Notebook'}.pdf`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  try {
    await FileSystem.copyAsync({ from: uri, to: named });
    await Sharing.shareAsync(named, {
      mimeType: 'application/pdf',
      dialogTitle: `${filename}.pdf`,
      UTI: 'com.adobe.pdf',
    });
  } finally {
    await deleteFiles([directory]);
  }
}

// Project first so a stroke, photo or text box crossing a page seam also
// marks the neighboring page. Keep the existing bounded writer for dense books.
async function exportBook(
  data: SerializedNotebookData, source: string, density: number,
  book: NonNullable<NonNullable<typeof PDFUtilsModule>['exportBookPages']>,
  pageSize: NotePageSize,
  progress?: ExportProgress,
): Promise<string | null> {
  const layout = pageLayout(pageSize);
  const empty = '{"pages":{}}';
  const payloads = data.pages.map(page => page.data || empty);
  const count = payloads.length;
  const assets = indexAssetsByPage(data.pages, layout.height);
  const hasInk = payloads.some(payload => payload !== empty && payload !== '{"documentStrokeOrder":[],"pages":{}}');
  if (hasInk && payloads.reduce((sum, p) => sum + p.length, 0) > 8 * 1024 * 1024) return null;
  progress?.update({ label: 'Checking pages for handwriting and images' });
  const drawings = hasInk
    ? await projectDocumentPages(payloads, Math.round(layout.height * density), payloads.map((_, i) => i))
    : payloads.map(() => empty);
  if (drawings.length !== count) throw new Error('Incomplete PDF ink projection');
  const edited = drawings.flatMap((ink, i) =>
    ink !== empty || assets[i].insertedElements.length || assets[i].textBoxes.length ? [i] : []);
  if (edited.length * 2 >= count) return null;
  const job = edited.length ? progress?.writing('Preparing marked pages', edited.length)
    : progress?.writing('Copying the original PDF');
  const excerpt = await book(source, count, edited, null, job ?? '');
  if (!excerpt || !edited.length) return excerpt;
  const temporary = [excerpt];
  try {
    const changes = await exportVectorNotebook(data, excerpt, 'pdf', density, edited, drawings, progress, pageSize);
    temporary.push(changes);
    const writing = progress?.writing('Writing the full PDF', count);
    return await book(source, count, edited, changes, writing ?? '');
  } finally {
    await deleteFiles(temporary);
  }
}

type RenderTemps = { passUris: string[]; mergedUri: string | null };

/** Writes the PDF and returns its temporary file. Shared by export and the PDF mirror. */
async function renderPdf(options: ExportOptions, temps: RenderTemps): Promise<string> {
  const { data, pdfBackgroundUri, backgroundType, progress } = options;
  const pageSize = options.pageSize ?? LEGACY_PAGE_SIZE;
  const layout = pageLayout(pageSize);
  if (!data.pages || data.pages.length === 0) throw new Error('Empty notebook');
  const selected = options.pageIndexes ?? data.pages.map((_, i) => i);
  if (!selected.length || selected.some(i => !Number.isInteger(i) || i < 0 || i >= data.pages.length)) {
    throw new Error('Invalid page selection');
  }
  const { passUris } = temps;
  progress?.update({ label: 'Preparing notebook pages' });
  const pixelRatio = PixelRatio.get();
  const nativeScale = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  if (supportsVectorPdfExport()) {
    const book = PDFUtilsModule?.exportBookPages;
    if (book && pdfBackgroundUri && selected.length === data.pages.length &&
        selected.every((index, i) => index === i && data.pages[i].pdfPageNumber === i + 1 &&
          pageBackgroundType(backgroundType, data.pages[i].pageType, i + 1) === 'pdf')) {
      temps.mergedUri = await exportBook(data, pdfBackgroundUri, nativeScale, book, pageSize, progress);
    }
    if (!temps.mergedUri) {
      if (pdfBackgroundUri) progress?.update({ label: 'Preparing existing PDF annotations' });
      const renderPdfUri = await resolvePdfRenderUri(pdfBackgroundUri);
      temps.mergedUri = await exportVectorNotebook(data, renderPdfUri, backgroundType, nativeScale, selected, undefined, progress, pageSize);
    }
    return temps.mergedUri;
  }

  const renderPdfUri = await resolvePdfRenderUri(pdfBackgroundUri);
  const exportWidth = Math.round(layout.width * nativeScale);
  const exportHeight = Math.round(layout.height * nativeScale);
  const pageCount = selected.length;
  const indexedAssets = indexAssetsByPage(data.pages, layout.height);
  const layerBoundaries = new Map(indexedAssets.flatMap((page, index) =>
    (page.insertedElements?.length || page.textBoxes?.length)
      ? [[index, overlayLayerBoundaries(page.insertedElements, page.textBoxes)] as const] : []));
  const sheets = await printSheets(data, selected, backgroundType, pdfBackgroundUri, pageSize, layout);
  const passes = groupPrintPasses(sheets, PRINT_PASS_PAGES);

  let printedPages = 0;
  for (const pass of passes) {
    progress?.update({ label: 'Rendering pages', done: printedPages, total: pageCount });
    const pageIndexes = pass.map(position => selected[position]);
    const sheet = sheets[pass[0]];
    const rasterUris = await collectExportImages({
      data,
      pageIndexes,
      exportWidth,
      exportHeight,
      pdfBackgroundUri: renderPdfUri,
      backgroundType,
      layerBoundaries,
    });
    if (rasterUris.length !== pageIndexes.length) {
      throw new Error(`Export rendered ${printedPages + rasterUris.length} of ${pageCount} pages`);
    }

    const printablePages = await preparePrintablePages(
      indexedAssets,
      rasterUris,
      pageIndexes,
    );
    const printed = await Print.printToFileAsync({
      html: buildPdfHtml(printablePages, { layout, sheet }),
      width: sheet.width,
      height: sheet.height,
      base64: false,
    });
    passUris.push(printed.uri);
    printedPages += pageIndexes.length;
  }

  progress?.update({ label: 'Combining PDF pages' });
  const pdfUri = await mergePrintedPasses(passUris);
  if (pdfUri !== passUris[0]) temps.mergedUri = pdfUri;
  await deleteFiles(passUris.filter((uri) => uri !== pdfUri));
  temps.passUris = passUris.filter((uri) => uri === pdfUri);
  return pdfUri;
}

/**
 * Renders the notebook to a temporary PDF without sharing it. The caller owns
 * the returned file and deletes it. Throws on failure after removing partial files.
 */
export async function renderNotebookPdf(options: Omit<ExportOptions, 'filename'>): Promise<string> {
  const temps: RenderTemps = { passUris: [], mergedUri: null };
  try {
    return await renderPdf({ ...options, filename: '' }, temps);
  } catch (error) {
    await deleteFiles(temps.mergedUri ? [...temps.passUris, temps.mergedUri] : temps.passUris);
    throw error;
  }
}

export async function exportNotebookAsPdf(
  options: ExportOptions,
): Promise<{ ok: boolean; uri?: string; error?: string }> {
  const { filename, progress } = options;
  const temps: RenderTemps = { passUris: [], mergedUri: null };
  foregroundExports++;
  try {
    const uri = await renderPdf(options, temps);
    progress?.update({ label: 'Opening the share sheet', sharing: true });
    if (supportsVectorPdfExport() && Platform.OS === 'ios' && PDFUtilsModule?.shareNotebookPdf) {
      await PDFUtilsModule.shareNotebookPdf(uri, filename);
    } else {
      await sharePdf(uri, filename);
    }
    return { ok: true, uri };
  } catch (error) {
    await deleteFiles(temps.mergedUri ? [...temps.passUris, temps.mergedUri] : temps.passUris);
    if (__DEV__) console.warn('[exportService] export failed', error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    foregroundExports--;
  }
}

let foregroundExports = 0;

/** True while the user waits on an export; background PDF work holds off. */
export function isForegroundExportActive(): boolean {
  return foregroundExports > 0;
}

/** Marks a long foreground job (library export or import). Call the result once when it ends. */
export function holdBackgroundPdfWork(): () => void {
  foregroundExports++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    foregroundExports--;
  };
}
