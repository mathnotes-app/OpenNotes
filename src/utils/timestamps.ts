// Pure helpers; loadable under plain `node --test`.

/**
 * A modification time strictly after `previousIso` and no earlier than
 * `nowMs`, so updatedAt only moves forward even within one clock tick.
 */
export function laterTimestamp(previousIso: string, nowMs: number): string {
  return new Date(Math.max(Date.parse(previousIso) + 1 || 0, nowMs)).toISOString();
}

/** Most recently updated first. */
export function byUpdatedDesc(a: { updatedAt: string }, b: { updatedAt: string }): number {
  return a.updatedAt < b.updatedAt ? 1 : -1;
}
