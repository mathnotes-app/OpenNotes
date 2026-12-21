/**
 * Options for the images a lasso selection is rendered to.
 *
 * The copied image is the selected ink in its authored colors on white paper:
 * white keeps the ink legible when pasted into apps with dark backgrounds,
 * where transparent black strokes would disappear, and matches PDF export.
 */
export const COPY_IMAGE_OPTIONS = { scale: 3, padding: 12, background: '#FFFFFF' } as const;

/** The engine's largest selection image padding, in points. */
const MAX_PADDING = 512;
const MIN_PADDING = 24;
/** White margin around the ink, in multiples of the selection height. */
const PADDING_PER_HEIGHT = 2;

/**
 * The image Copy as Text recognizes. Text detectors find lines whose height
 * is a modest share of the image, as on a page; a tight crop where one word
 * fills the whole image is missed. A white margin of twice the selection's
 * height frames it like a line on a page. Page images use the same 2x scale.
 */
export function recognitionImageOptions(selectionHeight: number) {
  const height = Number.isFinite(selectionHeight) && selectionHeight > 0 ? selectionHeight : 0;
  const padding = Math.min(MAX_PADDING, Math.max(MIN_PADDING, Math.round(height * PADDING_PER_HEIGHT)));
  return { scale: 2, padding, background: '#FFFFFF' } as const;
}
