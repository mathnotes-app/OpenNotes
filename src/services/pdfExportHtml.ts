import type { InkTextBox, InsertedElement } from '@mathnotes/mobile-ink';
import { imageLayerOrder, textLayerOrder } from '../utils/visualLayerOrder.ts';

// expo-print uses PDF points for page size, while HTML uses 96 CSS pixels per inch.
const CSS_PIXELS_PER_POINT = 96 / 72;

/** Note page in layout units, and the sheet it prints on in PDF points. */
export interface PrintGeometry {
  layout: { width: number; height: number };
  sheet: { width: number; height: number };
}

export interface PrintableImage {
  element: InsertedElement;
  dataUri: string;
}

export interface PrintablePage {
  rasterUri: string;
  inkUri?: string;
  inkGroups?: (string | null)[];
  layerBoundaries?: number[];
  images: PrintableImage[];
  textBoxes: InkTextBox[];
}

function contentPlacement({ layout, sheet }: PrintGeometry) {
  const cssWidth = sheet.width * CSS_PIXELS_PER_POINT;
  const cssHeight = sheet.height * CSS_PIXELS_PER_POINT;
  const scale = Math.min(cssWidth / layout.width, cssHeight / layout.height);
  return {
    scale,
    left: (cssWidth - layout.width * scale) / 2,
    top: (cssHeight - layout.height * scale) / 2,
  };
}

function inches(points: number): string {
  return Number((points / 72).toFixed(4)) + 'in';
}

function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Base64 image data URIs cannot contain HTML-special characters, so they are
// emitted as-is: escaping a multi-megabyte page raster would allocate five
// full copies of it. Anything else is escaped.
const BASE64_IMAGE_DATA_URI = /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]*$/i;

function imageSrc(uri: string): string {
  return BASE64_IMAGE_DATA_URI.test(uri) ? uri : escapeHtml(uri);
}

function safeColor(value: string): string {
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : '#000000';
}

function imageHtml(image: PrintableImage, order: number): string {
  const { element, dataUri } = image;
  const x = finite(element.x, 0);
  const y = finite(element.y, 0);
  const width = Math.max(1, finite(element.width, 240));
  const height = Math.max(1, finite(element.height, 240));
  const rotation = finite(element.rotation, 0);
  const crop = element.cropRect;
  const cropWidth = Math.max(0.001, finite(crop?.width, 1));
  const cropHeight = Math.max(0.001, finite(crop?.height, 1));
  const fullWidth = width / cropWidth;
  const fullHeight = height / cropHeight;
  const imageLeft = -finite(crop?.x, 0) * fullWidth;
  const imageTop = -finite(crop?.y, 0) * fullHeight;

  return '<div class="inserted-image" style="left:' + x + 'px;top:' + y +
    'px;width:' + width + 'px;height:' + height + 'px;z-index:' + order +
    ';transform:rotate(' + rotation + 'deg)">' +
    '<img src="' + imageSrc(dataUri) + '" style="left:' + imageLeft +
    'px;top:' + imageTop + 'px;width:' + fullWidth + 'px;height:' +
    fullHeight + 'px" /></div>';
}

function textBoxHtml(box: InkTextBox, order: number): string {
  if (!box.content) return '';
  const x = finite(box.x, 0);
  const y = finite(box.y, 0);
  const width = Math.max(1, finite(box.width, 200));
  const height = Math.max(1, finite(box.height, 100));
  const fontSize = Math.max(1, finite(box.fontSize, 18));

  return '<div class="text-box" style="left:' + x + 'px;top:' + y +
    'px;width:' + width + 'px;height:' + height + 'px;z-index:' + order +
    ';font-size:' + fontSize + 'px;color:' + safeColor(box.color) + '">' +
    escapeHtml(box.content) + '</div>';
}

/** Every page in one call prints on the same sheet: expo-print takes one paper size per job. */
export function buildPdfHtml(pages: PrintablePage[], geometry: PrintGeometry): string {
  const { layout, sheet } = geometry;
  const placement = contentPlacement(geometry);
  const pageHtml = pages.map((page) => {
    const items = [
      ...page.images.map(image => ({ layer: imageLayerOrder(image.element), z: finite(image.element.zIndex, 1), image })),
      ...page.textBoxes.map(box => ({ layer: textLayerOrder(box), z: 0, box })),
    ].sort((a, b) => a.layer - b.layer || a.z - b.z);
    let index = 0;
    let overlays = '';
    if (page.inkGroups && page.layerBoundaries) {
      const ink = (uri: string | null) => uri ? '<img class="raster ink" style="z-index:' +
        (++index) + '" src="' + imageSrc(uri) + '" />' : '';
      overlays += ink(page.inkGroups[0]);
      page.layerBoundaries.forEach((boundary, group) => {
        for (const entry of items.filter(item => item.layer === boundary)) {
          overlays += 'image' in entry ? imageHtml(entry.image, ++index) : textBoxHtml(entry.box, ++index);
        }
        overlays += ink(page.inkGroups![group + 1]);
      });
    } else {
      overlays = items.map(entry => 'image' in entry
        ? imageHtml(entry.image, ++index) : textBoxHtml(entry.box, ++index)).join('');
      if (page.inkUri) overlays += '<img class="raster ink" style="z-index:' +
        (++index) + '" src="' + imageSrc(page.inkUri) + '" />';
    }
    return '<section class="page"><div class="content" style="left:' +
      placement.left + 'px;top:' + placement.top + 'px;transform:scale(' +
      placement.scale + ')"><img class="raster" src="' +
      imageSrc(page.rasterUri) + '" />' + overlays +
      '</div></section>';
  }).join('');

  return '<!doctype html><html><head><meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width, initial-scale=1" />' +
    '<style>' +
    '*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}' +
    '@page{size:' + inches(sheet.width) + ' ' + inches(sheet.height) + ';margin:0}' +
    '.page{position:relative;width:' + inches(sheet.width) +
    ';height:' + inches(sheet.height) + ';margin:0;' +
    'overflow:hidden;page-break-inside:avoid;break-inside:avoid}' +
    '.page:not(:last-child){page-break-after:always;break-after:page}' +
    '.content{position:absolute;width:' + layout.width + 'px;height:' +
    layout.height + 'px;transform-origin:top left}' +
    '.raster{position:absolute;left:0;top:0;width:' + layout.width +
    'px;height:' + layout.height + 'px;' +
    'object-fit:contain;display:block}' +
    '.inserted-image{position:absolute;overflow:hidden;border-radius:4px}' +
    '.inserted-image img{position:absolute;max-width:none;max-height:none;' +
    'object-fit:cover;display:block}' +
    '.text-box{position:absolute;padding:8px;overflow:hidden;' +
    'white-space:pre-wrap;overflow-wrap:break-word;line-height:1.25;' +
    'font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif}' +
    '</style></head><body>' + pageHtml + '</body></html>';
}
