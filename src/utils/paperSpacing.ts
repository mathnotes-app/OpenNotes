import type { BackgroundType, GridSpacing, LineSpacing, PagePaperType } from '../types/note.ts';
import { resolvePageSize, type NotePageSize } from './pageSize.ts';

/** The parts of a note that decide what its pages are printed on. */
export interface NotePaper {
  backgroundType?: BackgroundType;
  lineSpacing?: LineSpacing;
  gridSpacing?: GridSpacing;
  pageSize?: NotePageSize;
}

/** The parts of a page that decide its own paper. */
export interface PaperPage {
  pageType?: string;
  pdfPageNumber?: number;
  paperType?: string;
}

/** The papers a page can be added on, in picker order. */
export const PAGE_PAPER_TYPES: readonly PagePaperType[] = ['plain', 'lined', 'grid', 'dotted', 'graph'];
export const GRID_SPACINGS: readonly GridSpacing[] = ['5mm', 'quarter-inch', '10mm', 'large'];

const POINTS_PER_INCH = 72;
/** Square size in PDF points. 'large' has none: it is the original layout-unit spacing. */
const GRID_POINTS: Readonly<Record<Exclude<GridSpacing, 'large'>, number>> = {
  '5mm': 5 * POINTS_PER_INCH / 25.4,
  'quarter-inch': POINTS_PER_INCH / 4,
  '10mm': 10 * POINTS_PER_INCH / 25.4,
};
/** The engine draws 8 to 200 squares across a page; unusual PDF page sizes are clamped to that. */
const MIN_SQUARES = 8;
const MAX_SQUARES = 200;

export function resolveLineSpacing(value: unknown): LineSpacing {
  return isLineSpacing(value) ? value : 'standard';
}

export function isLineSpacing(value: unknown): value is LineSpacing {
  return value === 'standard' || value === 'narrow' || value === 'compact' ||
    (typeof value === 'string' && /^custom-(?:1[2-9]|[2-5][0-9]|60)$/.test(value));
}

export function lineCount(value: LineSpacing): number {
  if (value === 'narrow') return 24;
  if (value === 'compact') return 36;
  if (value.startsWith('custom-')) return Number(value.slice(7));
  return 18;
}

export function customLineSpacing(count: number): LineSpacing {
  return `custom-${Number.isFinite(count) ? Math.max(12, Math.min(60, Math.round(count))) : 18}`;
}

export function isGridSpacing(value: unknown): value is GridSpacing {
  return (GRID_SPACINGS as readonly unknown[]).includes(value);
}

export function isPagePaperType(value: unknown): value is PagePaperType {
  return (PAGE_PAPER_TYPES as readonly unknown[]).includes(value);
}

export function hasGridSpacing(type: string | undefined): boolean {
  return type === 'grid' || type === 'dotted' || type === 'graph';
}

/** The usual square for the paper: 1/4 inch on US Letter, 5 mm on everything else. */
export function defaultGridSpacing(pageSize: unknown): GridSpacing {
  return resolvePageSize(pageSize).kind === 'letter' ? 'quarter-inch' : '5mm';
}

/**
 * The note's square size. A grid, dotted or graph note without one was made
 * before square sizes existed and people have written on it, so it keeps the
 * original large squares. Any other note has no squares yet, so a page of
 * grid paper added to it starts at the usual size.
 */
export function resolveGridSpacing(paper: NotePaper): GridSpacing {
  if (isGridSpacing(paper.gridSpacing)) return paper.gridSpacing;
  return hasGridSpacing(paper.backgroundType) ? 'large' : defaultGridSpacing(paper.pageSize);
}

/** Squares across the page, to the three decimals the engine reads. */
function squaresAcross(spacing: Exclude<GridSpacing, 'large'>, pageSize: unknown): number {
  const squares = resolvePageSize(pageSize).widthPt / GRID_POINTS[spacing];
  return Number(Math.min(MAX_SQUARES, Math.max(MIN_SQUARES, squares)).toFixed(3));
}

/** The engine's name for one paper type at the note's spacing. */
function engineBackground(type: BackgroundType, paper: NotePaper): string {
  if (type === 'lined') {
    const spacing = resolveLineSpacing(paper.lineSpacing);
    return spacing === 'standard' ? type : `lined-${spacing}`;
  }
  if (!hasGridSpacing(type)) return type;
  const spacing = resolveGridSpacing(paper);
  return spacing === 'large' ? type : `${type}-${squaresAcross(spacing, paper.pageSize)}`;
}

/** The note's own paper, for pages that do not choose one. */
export function paperBackgroundType(paper: NotePaper): string {
  return engineBackground(paper.backgroundType ?? 'plain', paper);
}

/** The kind of paper a page is on: its PDF page, the paper it was added with, or the note's. */
export function pagePaper(paper: Pick<NotePaper, 'backgroundType'>, page: PaperPage): BackgroundType {
  const { pageType, pdfPageNumber, paperType } = page;
  if (pageType === 'pdf') return 'pdf';
  if (paper.backgroundType === 'pdf' && !pageType && Number.isInteger(pdfPageNumber) && (pdfPageNumber ?? 0) > 0) return 'pdf';
  if (isPagePaperType(paperType)) return paperType;
  if (paper.backgroundType && paper.backgroundType !== 'pdf') return paper.backgroundType;
  return isPagePaperType(pageType) ? pageType : 'plain';
}

/** What the engine draws behind a page. Every screen, thumbnail and export goes through here. */
export function pageBackgroundType(paper: NotePaper, page: PaperPage): string {
  return engineBackground(pagePaper(paper, page), paper);
}

/** The paper type to store on a new page; null when it is simply the note's own paper. */
export function paperTypeForNewPage(paper: NotePaper, type: PagePaperType): PagePaperType | null {
  return type === pagePaper(paper, {}) ? null : type;
}

/** The paper fields of a note, without anything else about it. */
export function notePaper(note: NotePaper | null | undefined): NotePaper & { backgroundType: BackgroundType } {
  return {
    backgroundType: note?.backgroundType ?? 'plain',
    ...(note?.lineSpacing ? { lineSpacing: note.lineSpacing } : {}),
    ...(note?.gridSpacing ? { gridSpacing: note.gridSpacing } : {}),
    ...(note?.pageSize ? { pageSize: note.pageSize } : {}),
  };
}
