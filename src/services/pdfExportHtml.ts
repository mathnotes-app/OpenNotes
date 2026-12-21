import {
  contentPlacement, IMAGE_CORNER_RADIUS, printLayers, TEXT_LINE_HEIGHT, TEXT_PADDING,
  type ImageLayer, type PrintablePage, type PrintGeometry, type PrintLayer, type TextLayer,
} from './printLayers.ts';

export type { PrintableImage, PrintablePage, PrintGeometry } from './printLayers.ts';

// expo-print uses PDF points for page size, while HTML uses 96 CSS pixels per inch.
const CSS_PIXELS_PER_POINT = 96 / 72;

function inches(points: number): string {
  return Number((points / 72).toFixed(4)) + 'in';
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

function imageHtml(layer: ImageLayer, order: number): string {
  const { image } = layer;
  return '<div class="inserted-image" style="left:' + layer.x + 'px;top:' + layer.y +
    'px;width:' + layer.width + 'px;height:' + layer.height + 'px;z-index:' + order +
    ';transform:rotate(' + layer.rotation + 'deg)">' +
    '<img src="' + imageSrc(layer.uri) + '" style="left:' + image.left +
    'px;top:' + image.top + 'px;width:' + image.width + 'px;height:' +
    image.height + 'px" /></div>';
}

function textBoxHtml(layer: TextLayer, order: number): string {
  return '<div class="text-box" style="left:' + layer.x + 'px;top:' + layer.y +
    'px;width:' + layer.width + 'px;height:' + layer.height + 'px;z-index:' + order +
    ';font-size:' + layer.fontSize + 'px;color:' + layer.color + '">' +
    escapeHtml(layer.content) + '</div>';
}

function layerHtml(layer: PrintLayer, order: number): string {
  if (layer.kind === 'image') return imageHtml(layer, order);
  if (layer.kind === 'text') return textBoxHtml(layer, order);
  return '<img class="raster ink" style="z-index:' + order + '" src="' + imageSrc(layer.uri) + '" />';
}

/** Every page in one call prints on the same sheet: expo-print takes one paper size per job. */
export function buildPdfHtml(pages: PrintablePage[], geometry: PrintGeometry): string {
  const { layout, sheet } = geometry;
  const placement = contentPlacement(layout, {
    width: sheet.width * CSS_PIXELS_PER_POINT, height: sheet.height * CSS_PIXELS_PER_POINT,
  });
  const pageHtml = pages.map((page) => {
    // The first layer is always the page raster itself.
    const overlays = printLayers(page).slice(1);
    return '<section class="page"><div class="content" style="left:' +
      placement.left + 'px;top:' + placement.top + 'px;transform:scale(' +
      placement.scale + ')"><img class="raster" src="' +
      imageSrc(page.rasterUri) + '" />' +
      overlays.map((layer, index) => layerHtml(layer, index + 1)).join('') +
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
    '.inserted-image{position:absolute;overflow:hidden;border-radius:' + IMAGE_CORNER_RADIUS + 'px}' +
    '.inserted-image img{position:absolute;max-width:none;max-height:none;' +
    'object-fit:cover;display:block}' +
    '.text-box{position:absolute;padding:' + TEXT_PADDING + 'px;overflow:hidden;' +
    'white-space:pre-wrap;overflow-wrap:break-word;line-height:' + TEXT_LINE_HEIGHT + ';' +
    'font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif}' +
    '</style></head><body>' + pageHtml + '</body></html>';
}
