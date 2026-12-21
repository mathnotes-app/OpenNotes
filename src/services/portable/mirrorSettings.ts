// Stored "Auto-save PDFs" settings. Pure: loads under `node --test`.

export interface MirrorSettings {
  folder: { enabled: boolean; id: string; name: string } | null;
}

/**
 * Parses the stored settings. Untrusted: damaged or older values fall back to
 * "no folder". `legacyDrive` is true when the value still carries fields of
 * the removed iCloud Drive PDF copy (internal 1.4 builds), so the caller can
 * rewrite it without them.
 */
export function normalizeMirrorSettings(raw: string | null): { settings: MirrorSettings; legacyDrive: boolean } {
  let parsed: Record<string, unknown> | null = null;
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    parsed = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    parsed = null;
  }
  const folder = parsed?.folder as Partial<NonNullable<MirrorSettings['folder']>> | null | undefined;
  return {
    settings: {
      folder: folder && typeof folder === 'object' && typeof folder.id === 'string' && typeof folder.name === 'string'
        ? { enabled: folder.enabled === true, id: folder.id, name: folder.name } : null,
    },
    legacyDrive: !!parsed && ('icloud' in parsed || 'deviceId' in parsed),
  };
}

/** Local status records of the removed iCloud Drive PDF copy ("icloud-<account>-<folder>.json"). */
export function isLegacyDriveRecord(fileName: string): boolean {
  return /^icloud-.+\.json$/.test(fileName);
}
