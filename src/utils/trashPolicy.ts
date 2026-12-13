// Pure: loaded by `node --test`, so no React Native imports.
import type { NoteMetadata } from '../types/note';

/** How long a note stays in Recently Deleted before it is removed for good. */
export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function isTrashed(note: Pick<NoteMetadata, 'trashedAt'>): boolean {
  return typeof note.trashedAt === 'string' && note.trashedAt.length > 0;
}

/** Ids of trashed notes whose retention has run out at `nowIso`. */
export function expiredTrashIds(notes: readonly NoteMetadata[], nowIso: string): string[] {
  const now = Date.parse(nowIso);
  if (!Number.isFinite(now)) return [];
  return notes.filter(note => {
    if (!isTrashed(note)) return false;
    const trashedAt = Date.parse(note.trashedAt!);
    // An unparseable date is never treated as expired: keep the data.
    return Number.isFinite(trashedAt) && now - trashedAt >= TRASH_RETENTION_MS;
  }).map(note => note.id);
}

/** Whole days left before the note is removed (at least 0). */
export function trashDaysLeft(note: Pick<NoteMetadata, 'trashedAt'>, nowIso: string): number {
  const trashedAt = Date.parse(note.trashedAt ?? '');
  const now = Date.parse(nowIso);
  if (!Number.isFinite(trashedAt) || !Number.isFinite(now)) return Math.ceil(TRASH_RETENTION_MS / 86_400_000);
  return Math.max(0, Math.ceil((trashedAt + TRASH_RETENTION_MS - now) / 86_400_000));
}

/** Most recently deleted first. */
export function sortTrash<T extends Pick<NoteMetadata, 'trashedAt'>>(notes: readonly T[]): T[] {
  return [...notes].sort((a, b) => (b.trashedAt ?? '').localeCompare(a.trashedAt ?? ''));
}
