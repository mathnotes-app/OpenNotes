/**
 * Physical page sizes for notes.
 *
 * The editor lays every page out 820 layout units wide; the page height
 * follows the paper's aspect ratio. US Letter (612 x 792 pt) gives 1061, the
 * page every note had before page sizes existed, so a note without a stored
 * size is a Letter note. PDF export prints each page on a sheet of exactly the
 * stored point size, so printing is 1:1.
 */
export const PAGE_LAYOUT_WIDTH = 820;

export type PaperSizeKind = 'letter' | 'a4';
export type NotePageSizeKind = PaperSizeKind | 'pdf';

export interface NotePageSize {
  kind: NotePageSizeKind;
  /** Sheet width in PDF points (1/72 inch). */
  widthPt: number;
  /** Sheet height in PDF points (1/72 inch). */
  heightPt: number;
}

export const PAPER_SIZES: Readonly<Record<PaperSizeKind, NotePageSize>> = {
  letter: { kind: 'letter', widthPt: 612, heightPt: 792 },
  a4: { kind: 'a4', widthPt: 595.28, heightPt: 841.89 },
};

export const PAPER_SIZE_KINDS: readonly PaperSizeKind[] = ['letter', 'a4'];

/** Regions where US Letter is the standard office paper; everywhere else uses A4. */
const LETTER_REGIONS: ReadonlySet<string> = new Set(['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'VE', 'GT', 'PR']);

/**
 * Page size for new notes before the user has picked one: the paper sold in
 * the device's region. An unknown region falls back to A4, the international
 * standard.
 */
export function defaultPaperSizeForRegion(regionCode: string | null | undefined): PaperSizeKind {
  return regionCode && LETTER_REGIONS.has(regionCode.toUpperCase()) ? 'letter' : 'a4';
}
export const LEGACY_PAGE_SIZE = PAPER_SIZES.letter;

/** PDF pages outside this range are clamped to it (points; 14400 is the PDF user-space limit). */
const MIN_PAGE_POINTS = 72;
const MAX_PAGE_POINTS = 14400;
/** Pages taller than 4:1 or wider than 1:4 make the editor unusable; clamp the layout ratio. */
const MIN_ASPECT = 0.25;
const MAX_ASPECT = 4;

export function isPaperSizeKind(value: unknown): value is PaperSizeKind {
  return (PAPER_SIZE_KINDS as readonly unknown[]).includes(value);
}

function isPagePoints(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= MIN_PAGE_POINTS && value <= MAX_PAGE_POINTS;
}

/** Validates a stored page size. Returns null for anything malformed. */
export function parseNotePageSize(value: unknown): NotePageSize | null {
  if (!value || typeof value !== 'object') return null;
  const { kind, widthPt, heightPt } = value as Record<string, unknown>;
  if (isPaperSizeKind(kind)) return PAPER_SIZES[kind];
  if (kind !== 'pdf' || !isPagePoints(widthPt) || !isPagePoints(heightPt)) return null;
  return { kind: 'pdf', widthPt, heightPt };
}

/** The note's page size; notes saved before page sizes existed are US Letter. */
export function resolvePageSize(value: unknown): NotePageSize {
  return parseNotePageSize(value) ?? LEGACY_PAGE_SIZE;
}

/** Page size taken from an imported PDF's first page, or Letter when it cannot be measured. */
export function pdfPageSize(widthPt: unknown, heightPt: unknown): NotePageSize {
  if (typeof widthPt !== 'number' || typeof heightPt !== 'number'
    || !Number.isFinite(widthPt) || !Number.isFinite(heightPt) || widthPt <= 0 || heightPt <= 0) {
    return LEGACY_PAGE_SIZE;
  }
  const clamp = (value: number) => Math.min(MAX_PAGE_POINTS, Math.max(MIN_PAGE_POINTS, value));
  return { kind: 'pdf', widthPt: clamp(widthPt), heightPt: clamp(heightPt) };
}

export interface PageLayout {
  width: number;
  height: number;
}

/** Layout size of one page in editor units: 820 wide, height from the paper's aspect. */
export function pageLayout(size: NotePageSize): PageLayout {
  const aspect = Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, size.heightPt / size.widthPt));
  return { width: PAGE_LAYOUT_WIDTH, height: Math.round(PAGE_LAYOUT_WIDTH * aspect) };
}

export function pageLayoutHeight(value: unknown): number {
  return pageLayout(resolvePageSize(value)).height;
}

/** Physical sheet for vector PDF export: exact paper points, or the source page for PDF notes. */
export function exportSheet(size: NotePageSize, hasPdfPage: boolean): { width: number; height: number } | 'source' {
  if (hasPdfPage) return 'source';
  return { width: size.widthPt, height: size.heightPt };
}

export interface SheetSize {
  width: number;
  height: number;
}

/** Shapes within this relative difference count as the same paper (integer layout heights round). */
const SHAPE_TOLERANCE = 0.005;

/**
 * The printed sheet for a page whose background is a PDF page of `source`
 * points, laid out on a canvas of `layout` units. Mirrors the engine's
 * 'source' sheet: the PDF page keeps its own size, and when its shape differs
 * from the canvas the sheet grows to hold the whole canvas around it.
 */
export function pdfSourceSheet(layout: PageLayout, source: SheetSize): SheetSize {
  const canvasAspect = layout.height / layout.width;
  const sourceAspect = source.height / source.width;
  if (Math.abs(canvasAspect - sourceAspect) <= SHAPE_TOLERANCE * sourceAspect) {
    return { width: source.width, height: source.height };
  }
  const fitScale = Math.min(layout.width / source.width, layout.height / source.height);
  return { width: layout.width / fitScale, height: layout.height / fitScale };
}

export function samePageSize(a: NotePageSize, b: NotePageSize): boolean {
  return a.kind === b.kind && a.widthPt === b.widthPt && a.heightPt === b.heightPt;
}

/** Whether a note's page size may be changed in place. PDF pages are fixed by the document. */
export function canChangePageSize(backgroundType: string): boolean {
  return backgroundType !== 'pdf';
}

/**
 * Splits pages into print passes of at most `maxPages`, starting a new pass
 * whenever the sheet size changes, so each pass prints on one paper size and
 * the merged PDF keeps the original page order.
 */
export function groupPrintPasses(sheets: readonly SheetSize[], maxPages: number): number[][] {
  const passes: number[][] = [];
  sheets.forEach((sheet, index) => {
    const pass = passes[passes.length - 1];
    const previous = pass ? sheets[pass[pass.length - 1]] : null;
    if (pass && pass.length < maxPages && previous
      && previous.width === sheet.width && previous.height === sheet.height) {
      pass.push(index);
    } else {
      passes.push([index]);
    }
  });
  return passes;
}
