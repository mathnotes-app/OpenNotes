import type { InkTextBox, InsertedElement } from '@mathnotes/mobile-ink';
import { imageLayerOrder, textLayerOrder } from '../utils/visualLayerOrder.ts';

// One printed page as an ordered list of layers, bottom first, in note
// layout units (820 wide). The HTML printer and the native Android PDF writer
// both draw from this list, so a page looks the same whichever prints it.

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

/** Note page in layout units, and the sheet it prints on in PDF points. */
export interface PrintGeometry {
  layout: { width: number; height: number };
  sheet: { width: number; height: number };
}

/** A full-page raster: the page background, or one group of ink strokes. */
export interface RasterLayer { kind: 'raster'; uri: string; ink: boolean }

/**
 * An inserted image. The box (x, y, width, height) is rotated about its center
 * and clipped with rounded corners; the image covers the rect `image`, given
 * relative to the box, which places the crop.
 */
export interface ImageLayer {
  kind: 'image';
  uri: string;
  x: number; y: number; width: number; height: number;
  rotation: number;
  image: { left: number; top: number; width: number; height: number };
}

export interface TextLayer {
  kind: 'text';
  content: string;
  x: number; y: number; width: number; height: number;
  fontSize: number;
  color: string;
}

export type PrintLayer = RasterLayer | ImageLayer | TextLayer;

/** Padding, corner radius and line height shared by both printers. */
export const TEXT_PADDING = 8;
export const IMAGE_CORNER_RADIUS = 4;
export const TEXT_LINE_HEIGHT = 1.25;

export function finite(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function safeColor(value: string): string {
  return /^#[0-9a-f]{3,8}$/i.test(value) ? value : '#000000';
}

function imageLayer({ element, dataUri }: PrintableImage): ImageLayer {
  const width = Math.max(1, finite(element.width, 240));
  const height = Math.max(1, finite(element.height, 240));
  const crop = element.cropRect;
  const fullWidth = width / Math.max(0.001, finite(crop?.width, 1));
  const fullHeight = height / Math.max(0.001, finite(crop?.height, 1));
  return {
    kind: 'image',
    uri: dataUri,
    x: finite(element.x, 0),
    y: finite(element.y, 0),
    width,
    height,
    rotation: finite(element.rotation, 0),
    image: { left: -finite(crop?.x, 0) * fullWidth, top: -finite(crop?.y, 0) * fullHeight, width: fullWidth, height: fullHeight },
  };
}

function textLayer(box: InkTextBox): TextLayer | null {
  if (!box.content) return null;
  return {
    kind: 'text',
    content: box.content,
    x: finite(box.x, 0),
    y: finite(box.y, 0),
    width: Math.max(1, finite(box.width, 200)),
    height: Math.max(1, finite(box.height, 100)),
    fontSize: Math.max(1, finite(box.fontSize, 18)),
    color: safeColor(box.color),
  };
}

/**
 * The page's layers, bottom first: the background raster, then ink groups
 * interleaved with images and text at their layer boundaries (or, without
 * boundaries, images and text under one ink layer).
 */
export function printLayers(page: PrintablePage): PrintLayer[] {
  const items = [
    ...page.images.map(image => ({ layer: imageLayerOrder(image.element), z: finite(image.element.zIndex, 1), image })),
    ...page.textBoxes.map(box => ({ layer: textLayerOrder(box), z: 0, box })),
  ].sort((a, b) => a.layer - b.layer || a.z - b.z);
  const overlay = (entry: typeof items[number]): PrintLayer | null =>
    'image' in entry ? imageLayer(entry.image) : textLayer(entry.box);
  const layers: (PrintLayer | null)[] = [{ kind: 'raster', uri: page.rasterUri, ink: false }];
  const ink = (uri: string | null | undefined): RasterLayer | null => uri ? { kind: 'raster', uri, ink: true } : null;
  if (page.inkGroups && page.layerBoundaries) {
    const groups = page.inkGroups;
    layers.push(ink(groups[0]));
    page.layerBoundaries.forEach((boundary, group) => {
      for (const entry of items.filter(item => item.layer === boundary)) layers.push(overlay(entry));
      layers.push(ink(groups[group + 1]));
    });
  } else {
    for (const entry of items) layers.push(overlay(entry));
    layers.push(ink(page.inkUri));
  }
  return layers.filter((layer): layer is PrintLayer => layer !== null);
}

/** Where the page content sits on its sheet, in the sheet's units. */
export function contentPlacement(layout: PrintGeometry['layout'], sheet: { width: number; height: number }) {
  const scale = Math.min(sheet.width / layout.width, sheet.height / layout.height);
  return { scale, left: (sheet.width - layout.width * scale) / 2, top: (sheet.height - layout.height * scale) / 2 };
}
