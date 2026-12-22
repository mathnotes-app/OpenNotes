// Removes temporary export and import files left behind when the app was
// closed in the middle of a transfer (for example while the share sheet was
// open). Runs once at launch, before any transfer can start.
import * as FS from 'expo-file-system/legacy';

const STALE = /^(?:library-export-[0-9]+|library-import-[0-9]+|pdf-import-[0-9]+|portable-import)$/;

let cleaning: Promise<void> | null = null;

/** Runs the cleanup once per launch; transfers await it before creating files. */
export function cleanStaleTransfers(): Promise<void> {
  cleaning ??= removeStale().catch(error => console.warn('[transferCleanup] cleanup failed', error));
  return cleaning;
}

async function removeStale(): Promise<void> {
  const caches = FS.cacheDirectory;
  if (!caches) return;
  const names = await FS.readDirectoryAsync(caches);
  for (const name of names) {
    if (!STALE.test(name)) continue;
    await FS.deleteAsync(caches + name, { idempotent: true })
      .catch(error => console.warn('[transferCleanup] could not remove', name, error));
  }
}
