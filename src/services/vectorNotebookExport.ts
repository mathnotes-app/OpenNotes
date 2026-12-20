import type { ExportProgress } from './exportProgress';
import {
  projectDocumentPages, splitProjectedPageByLayers, writeVectorPdf,
  type SerializedNotebookData, type VectorPdfLayer,
} from '@mathnotes/mobile-ink';
import { indexAssetsByPage } from '../utils/continuousAssets';
import { imageLayerOrder, textLayerOrder } from '../utils/visualLayerOrder';
import { pageBackgroundType } from '../utils/paperSpacing';
import { LEGACY_PAGE_SIZE, exportSheet, pageLayout, type NotePageSize } from '../utils/pageSize';

export async function exportVectorNotebook(
  data: SerializedNotebookData,
  pdfUri: string | undefined,
  backgroundType: string | undefined,
  density: number,
  selected: number[],
  bookDrawings?: string[],
  progress?: ExportProgress,
  pageSize: NotePageSize = LEGACY_PAGE_SIZE,
): Promise<string> {
  const label = bookDrawings ? 'Adding notes to marked pages' : 'Rendering PDF pages';
  progress?.update({ label, done: 0, total: selected.length });
  const layout = pageLayout(pageSize);
  const width = Math.round(layout.width * density);
  const height = Math.round(layout.height * density);
  const assets = indexAssetsByPage(data.pages, layout.height);
  const payloads = data.pages.map(page => page.data ?? '{"pages":{}}');
  // Each projection decodes the entire document to preserve strokes crossing
  // page boundaries. Batch selected pages by ink size, never by PDF file size.
  const inkBytes = payloads.reduce((sum, payload) => sum + payload.length, 0);
  const batchSize = Math.max(8, Math.min(128, Math.floor(8 * 1024 * 1024 / Math.max(1, inkBytes))));
  let projected: string[] = [];
  return writeVectorPdf(pdfUri, selected.length, async outputIndex => {
    // The native writer awaits the previous append before requesting the next page.
    progress?.update({ label, done: outputIndex, total: selected.length });
    const index = selected[outputIndex];
    const page = data.pages[index];
    const paper = pageBackgroundType(backgroundType, page.pageType, page.pdfPageNumber);
    const overlays: { order: number; zIndex: number; layer: VectorPdfLayer }[] = [];
    for (const element of assets[index].insertedElements ?? []) {
      const uri = element.sourceUri ?? element.renderedImageUri;
      if (!uri) {
        if (element.type === 'image') throw new Error('Inserted image has no source');
        continue;
      }
      overlays.push({
        order: imageLayerOrder(element),
        zIndex: element.zIndex ?? 1,
        layer: {
          kind: 'image', uri, x: element.x * density, y: element.y * density,
          width: (element.width ?? 240) * density, height: (element.height ?? 240) * density,
          rotation: element.rotation, crop: element.cropRect, cornerRadius: 4 * density,
        },
      });
    }
    for (const box of assets[index].textBoxes ?? []) {
      if (!box.content) continue;
      overlays.push({
        order: textLayerOrder(box),
        zIndex: 0,
        layer: {
          kind: 'text', text: box.content, color: box.color,
          fontSize: (box.fontSize ?? 18) * density, padding: 8 * density,
          x: box.x * density, y: box.y * density,
          width: box.width * density, height: (box.height ?? 100) * density,
        },
      });
    }
    const offset = outputIndex % batchSize;
    if (!bookDrawings && offset === 0) {
      const indices = selected.slice(outputIndex, outputIndex + batchSize);
      projected = await projectDocumentPages(payloads, height, indices);
      if (projected.length !== indices.length) throw new Error('Incomplete PDF ink projection');
    }
    const ink = bookDrawings ? bookDrawings[index] : projected[offset];
    if (!ink) throw new Error('Could not project the saved notebook page');
    const boundaries = [...new Set(overlays.map(item => item.order))].sort((a, b) => a - b);
    const groups = boundaries.length ? await splitProjectedPageByLayers(ink, boundaries) : [ink];
    if (groups.length !== boundaries.length + 1) throw new Error('Could not split notebook layers');
    const layers: VectorPdfLayer[] = [{ kind: 'ink', drawing: groups[0] }];
    boundaries.forEach((order, group) => {
      for (const entry of overlays.filter(item => item.order === order).sort((a, b) => a.zIndex - b.zIndex)) {
        layers.push(entry.layer);
      }
      layers.push({ kind: 'ink', drawing: groups[group + 1] });
    });
    return {
      width, height, density: 2, pageIndex: index, layers,
      sheet: exportSheet(pageSize, paper === 'pdf'),
      ...(paper === 'pdf' ? { pdfPage: bookDrawings ? outputIndex + 1 : page.pdfPageNumber ?? index + 1 } : { paper }),
    };
  });
}
