import { assetArea, confineAssetRect, type AssetConfinement } from './assetConfinement.ts';

type Transform = { scale: number; translateX: number; translateY: number; containerWidth: number; containerHeight: number };

/**
 * Center an inserted image in the visible notebook, retaining one page owner.
 * With 'page' confinement (horizontal paging) the image goes on `visiblePage`,
 * since the viewport center can sit in a masked neighbor; with 'document' it
 * goes where the viewport center is. The image stays inside that page or the
 * document, shrinking only if it is larger.
 */
export function insertImagePosition(transform: Transform | null, pageWidth: number, pageHeight: number,
  pageCount: number, contentPadding: number, width: number, height: number, visiblePage: number,
  confinement: AssetConfinement) {
  const count = Math.max(1, pageCount);
  const shownPage = Math.max(0, Math.min(count - 1, visiblePage));
  const valid = transform && [transform.scale, transform.translateX, transform.translateY,
    transform.containerWidth, transform.containerHeight].every(Number.isFinite) && transform.scale > 0;
  const centerX = valid ? pageWidth / 2 - transform.translateX / transform.scale : pageWidth / 2;
  const centerY = valid ? transform.containerHeight / 2 - transform.translateY / transform.scale - contentPadding
    : shownPage * pageHeight + pageHeight / 2;
  const clampedCenterY = Math.max(0, Math.min(count * pageHeight - 0.001, centerY));
  const pageIndex = confinement === 'page' ? shownPage : Math.min(count - 1, Math.floor(clampedCenterY / pageHeight));
  const placed = confineAssetRect({ x: centerX - width / 2, y: clampedCenterY - height / 2, width, height },
    assetArea(confinement, pageIndex, pageWidth, pageHeight, count));
  return { pageIndex, x: placed.x, y: placed.y - pageIndex * pageHeight, width: placed.width, height: placed.height };
}
