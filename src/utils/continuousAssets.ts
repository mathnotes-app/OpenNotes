import type { InkTextBox, InsertedElement, NotebookPage } from '@mathnotes/mobile-ink';
import { confineAssetRect, type AssetArea } from './assetConfinement.ts';

/** Assets retain one owner page; editing uses notebook coordinates. */
export function assetInNotebook<T extends { y?: number }>(asset: T, owner: number, pageHeight: number): T {
  return { ...asset, y: (asset.y ?? 0) + owner * pageHeight };
}

export function patchForOwner<T extends { y?: number }>(patch: T, owner: number, pageHeight: number): T {
  return patch.y === undefined ? patch : { ...patch, y: patch.y - owner * pageHeight };
}

/** ImageInsertOverlay draws an image without a stored size at 240 x 240. */
const DEFAULT_IMAGE_SIZE = 240;

type AssetBounds = { y?: number; width?: number; height?: number; rotation?: number };
type PageAssets = { insertedElements: InsertedElement[]; textBoxes: InkTextBox[] };

function verticalBounds(asset: AssetBounds, defaultWidth: number, defaultHeight: number) {
  const width = asset.width ?? defaultWidth;
  const height = asset.height ?? defaultHeight;
  const angle = (asset.rotation ?? 0) * Math.PI / 180;
  const halfExtent = (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height) / 2;
  const center = (asset.y ?? 0) + height / 2;
  return { top: center - halfExtent, bottom: center + halfExtent };
}

/** Index once per export: cost follows assets and overlaps, not pages × assets. */
export function indexAssetsByPage(pages: NotebookPage[], pageHeight: number): PageAssets[] {
  if (!Number.isFinite(pageHeight) || pageHeight <= 0) throw new Error('Invalid page height');
  const indexed: PageAssets[] = pages.map(() => ({ insertedElements: [], textBoxes: [] }));
  function project<T extends AssetBounds>(
    asset: T, owner: number, defaultWidth: number, defaultHeight: number,
    append: (target: number, local: T) => void,
  ) {
    const global = assetInNotebook(asset, owner, pageHeight);
    const bounds = verticalBounds(global, defaultWidth, defaultHeight);
    if (!Number.isFinite(bounds.top) || !Number.isFinite(bounds.bottom)) {
      throw new Error('Cannot export an asset with invalid geometry');
    }
    const first = Math.max(0, Math.floor(bounds.top / pageHeight));
    const last = Math.min(pages.length - 1, Math.ceil(bounds.bottom / pageHeight) - 1);
    for (let target = first; target <= last; target += 1) {
      append(target, assetInNotebook(asset, owner - target, pageHeight));
    }
  }
  pages.forEach((page, owner) => {
    for (const asset of page.insertedElements ?? []) {
      project(asset, owner, DEFAULT_IMAGE_SIZE, DEFAULT_IMAGE_SIZE, (target, local) => indexed[target].insertedElements.push(local));
    }
    for (const asset of page.textBoxes ?? []) {
      project(asset, owner, 200, 100, (target, local) => indexed[target].textBoxes.push(local));
    }
  });
  return indexed;
}

/** Export projections only: never persist these copies or give them new IDs. */
export function assetsForPage(pages: NotebookPage[], target: number, pageHeight: number): PageAssets {
  return indexAssetsByPage(pages, pageHeight)[target] ?? { insertedElements: [], textBoxes: [] };
}

/**
 * A duplicate sits 20 pt right and down from the original, inside `area`
 * (notebook coordinates). It carries a size only when the original is larger
 * than the area and had to shrink. The returned y stays local to the
 * original's owner page.
 */
export function duplicateAssetPosition(
  asset: { x: number; y: number; width?: number; height?: number; rotation?: number },
  owner: number,
  pageHeight: number,
  area: AssetArea,
) {
  const width = asset.width ?? DEFAULT_IMAGE_SIZE;
  const height = asset.height ?? DEFAULT_IMAGE_SIZE;
  const placed = confineAssetRect({
    x: asset.x + 20, y: owner * pageHeight + asset.y + 20, width, height, rotation: asset.rotation,
  }, area);
  const position = { x: placed.x, y: placed.y - owner * pageHeight };
  return placed.width === width ? position : { ...position, width: placed.width, height: placed.height };
}
