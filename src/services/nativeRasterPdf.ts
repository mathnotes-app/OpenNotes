// Android writes notebook PDFs natively (RasterPdfWriter.kt) instead of
// printing HTML in an offscreen WebView: the WebView's renderer process can be
// torn down mid-print, which left exports and Auto-save PDFs waiting forever.
import { printLayers, type PrintablePage, type PrintGeometry, type PrintLayer } from './printLayers.ts';

/** One page for the native writer: its sheet in points, its layout, and its layers bottom first. */
export interface NativePdfPage {
  sheet: { width: number; height: number };
  layout: { width: number; height: number };
  layers: PrintLayer[];
}

export interface RasterPdfNative {
  beginRasterPdf(): Promise<string>;
  addRasterPdfPage(id: string, page: NativePdfPage): Promise<void>;
  /** The finished PDF's file:// URI; the caller owns and deletes it. */
  finishRasterPdf(id: string): Promise<string>;
  cancelRasterPdf(id: string): Promise<void>;
}

/** The native writer, or a clear error when this build lacks it. */
export function requireRasterPdfNative(module: Partial<RasterPdfNative> | undefined): RasterPdfNative {
  const { beginRasterPdf, addRasterPdfPage, finishRasterPdf, cancelRasterPdf } = module ?? {};
  if (!beginRasterPdf || !addRasterPdfPage || !finishRasterPdf || !cancelRasterPdf) {
    throw new Error('PDF export is unavailable on this device');
  }
  return module as RasterPdfNative;
}

export function nativePdfPage(page: PrintablePage, geometry: PrintGeometry): NativePdfPage {
  return { sheet: geometry.sheet, layout: geometry.layout, layers: printLayers(page) };
}

/**
 * Opens a native PDF, lets `draw` add its pages, and returns the finished
 * file. Any failure discards the partial file before the error is rethrown.
 */
export async function writeRasterPdf(
  native: RasterPdfNative,
  draw: (add: (page: NativePdfPage) => Promise<void>) => Promise<void>,
): Promise<string> {
  const id = await native.beginRasterPdf();
  try {
    await draw(page => native.addRasterPdfPage(id, page));
    return await native.finishRasterPdf(id);
  } catch (error) {
    await native.cancelRasterPdf(id).catch((cancelError: unknown) =>
      console.warn('[nativeRasterPdf] could not discard a failed PDF', cancelError));
    throw error;
  }
}
