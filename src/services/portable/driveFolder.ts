// Which folder inside OpenNotes' iCloud Drive container this device writes
// its PDFs to. Pure: loads under `node --test`.
import { sanitizeComponent } from './fileNames.ts';

export const DRIVE_MARKER = '.opennotes-pdfs.json';

export interface DriveFolderFiles {
  /** Contents of `path` inside the iCloud PDF folder `folder`, or null when absent. */
  readText(folder: string, path: string): Promise<string | null>;
  writeText(folder: string, path: string, text: string): Promise<void>;
}

/** Candidate names in order: the folder used before, "PDFs", then per-device names. */
export function driveFolderCandidates(base: string, previous: string | null, device: string): string[] {
  const label = sanitizeComponent(device, 'Device').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'Device';
  const names = [previous, base, `${base} (${label})`, ...Array.from({ length: 20 }, (_, i) => `${base} (${label} ${i + 2})`)];
  return names.filter((name, index): name is string => !!name && names.indexOf(name) === index);
}

function markerOwner(raw: string): unknown {
  try {
    return (JSON.parse(raw) as { device?: unknown } | null)?.device ?? null;
  } catch {
    return null;
  }
}

/**
 * Picks this device's PDF folder: "PDFs", or "PDFs (<device>)" when another
 * device already keeps "PDFs". A hidden marker records the owner, so two
 * devices never write the same files and neither overwrites or deletes the
 * other's PDFs. Returns null when every candidate belongs to another device.
 */
export async function claimDriveFolder(
  files: DriveFolderFiles, base: string, previous: string | null, deviceId: string, deviceName: string,
): Promise<string | null> {
  for (const name of driveFolderCandidates(base, previous, deviceName)) {
    const raw = await files.readText(name, DRIVE_MARKER);
    if (raw !== null) {
      if (markerOwner(raw) === deviceId) return name;
      continue;
    }
    // Unclaimed. Claiming a folder that already holds files is safe: the
    // engine never touches files it did not write.
    await files.writeText(name, DRIVE_MARKER, JSON.stringify({
      device: deviceId,
      note: 'Written by OpenNotes. Keep this file so this device recognizes its PDFs.',
    }));
    return name;
  }
  return null;
}
