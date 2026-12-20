import type { NotePageSize } from '../utils/pageSize';

export type BackgroundType =
  | 'plain'
  | 'grid'
  | 'lined'
  | 'dotted'
  | 'graph'
  | 'pdf';

export type LineSpacing = 'standard' | 'narrow' | 'compact' | `custom-${number}`;

export const BACKGROUND_TYPES: BackgroundType[] = [
  'plain',
  'lined',
  'grid',
  'dotted',
  'graph',
  'pdf',
];

export interface FolderMetadata {
  id: string;
  name: string;
  /** Containing folder, or null at the library root. */
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  trashedAt?: string;
}

export interface NoteMetadata {
  id: string;
  title: string;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
  trashedAt?: string;
  backgroundType: BackgroundType;
  lineSpacing?: LineSpacing;
  /** Physical page size. Missing on notes saved before page sizes existed: those are US Letter. */
  pageSize?: NotePageSize;
  pdfUri: string | null;
  thumbnailUri: string | null;
  thumbnailVersion?: number;
  customCoverUri?: string | null;
}
