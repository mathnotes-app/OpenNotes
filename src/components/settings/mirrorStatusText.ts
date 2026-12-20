import type { DestinationErrorCode, MirrorStatus } from '../../services/portable/mirrorEngine';
import type { PortableStrings } from '../../i18n/portable/en';

const MAX_TITLES = 5;

export function titleList(p: PortableStrings, titles: string[]): string {
  const shown = titles.slice(0, MAX_TITLES).map(title => `“${title}”`).join(', ');
  return titles.length > MAX_TITLES ? `${shown} ${p.andMore(titles.length - MAX_TITLES)}` : shown;
}

export function errorText(p: PortableStrings, code: DestinationErrorCode): string {
  switch (code) {
    case 'permission': return p.errorPermission;
    case 'missing': return p.errorMissing;
    case 'full': return p.errorFull;
    case 'unavailable': return p.errorUnavailable;
    case 'io': return p.errorIo;
  }
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  try {
    return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return date.toLocaleString();
  }
}

export interface StatusLines {
  /** The main line: progress, error or last save. */
  headline: string;
  isError: boolean;
  /** Extra lines about individual notes. */
  notes: string[];
}

/** What Settings says about one destination. */
export function statusLines(p: PortableStrings, status: MirrorStatus | null, syncing: boolean): StatusLines {
  const notes: string[] = [];
  if (status?.failedNotes.length) notes.push(p.failedNotes(titleList(p, status.failedNotes)));
  if (status?.keptEdited.length) notes.push(p.keptEdited(status.keptEdited.length));
  if (syncing) return { headline: p.saving, isError: false, notes };
  if (status?.error) return { headline: errorText(p, status.error), isError: true, notes };
  if (status?.remaining) return { headline: p.waiting(status.remaining), isError: false, notes };
  if (status?.lastSyncAt) return { headline: p.lastSaved(formatTime(status.lastSyncAt)), isError: false, notes };
  return { headline: p.notSavedYet, isError: false, notes };
}
