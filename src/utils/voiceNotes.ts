/**
 * Voice notes recorded alongside ink. Pure helpers: no React Native imports so
 * they run under the Node test runner.
 *
 * Sync model: while a recording runs, the canvas stamps each new stroke with the
 * wall-clock time it began. A stroke at time T belongs to the recording whose
 * span [startedAtMs, startedAtMs + durationMs] contains T, at audio offset
 * T - startedAtMs.
 */

export interface VoiceRecording {
  /** File-safe id; the audio lives at recordings/<noteId>/<id>.m4a. */
  id: string;
  /** Wall-clock start, ms since the epoch. */
  startedAtMs: number;
  durationMs: number;
}

export const MAX_RECORDINGS_PER_NOTE = 500;
const RECORDING_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** Ten hours: anything longer is treated as corrupt metadata. */
const MAX_DURATION_MS = 10 * 60 * 60 * 1000;

export function isRecordingId(value: unknown): value is string {
  return typeof value === 'string' && RECORDING_ID.test(value);
}

export function recordingFileName(id: string): string {
  if (!isRecordingId(id)) throw new Error('Invalid recording id');
  return `${id}.m4a`;
}

function normalizeRecording(value: unknown): VoiceRecording | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (!isRecordingId(v.id)) return null;
  if (typeof v.startedAtMs !== 'number' || !Number.isSafeInteger(v.startedAtMs) || v.startedAtMs <= 0) return null;
  if (typeof v.durationMs !== 'number' || !Number.isSafeInteger(v.durationMs)
    || v.durationMs <= 0 || v.durationMs > MAX_DURATION_MS) return null;
  return { id: v.id, startedAtMs: v.startedAtMs, durationMs: v.durationMs };
}

/** Valid, unique recordings sorted by start time; undefined when there are none. */
export function normalizeRecordings(value: unknown): VoiceRecording[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const out: VoiceRecording[] = [];
  for (const entry of value) {
    const recording = normalizeRecording(entry);
    if (!recording || seen.has(recording.id)) continue;
    seen.add(recording.id);
    out.push(recording);
    if (out.length >= MAX_RECORDINGS_PER_NOTE) break;
  }
  out.sort((a, b) => a.startedAtMs - b.startedAtMs || a.id.localeCompare(b.id));
  return out.length ? out : undefined;
}

/** The recording that was running when a stroke was written, and the audio offset to seek to. */
export function recordingForStrokeTime(
  recordings: readonly VoiceRecording[] | undefined, strokeTimeMs: number,
): { recording: VoiceRecording; offsetMs: number } | null {
  if (!recordings?.length || !Number.isFinite(strokeTimeMs)) return null;
  let match: VoiceRecording | null = null;
  for (const recording of recordings) {
    if (strokeTimeMs >= recording.startedAtMs && strokeTimeMs <= recording.startedAtMs + recording.durationMs) {
      // Overlaps should not happen; prefer the most recent start if they do.
      if (!match || recording.startedAtMs >= match.startedAtMs) match = recording;
    }
  }
  if (!match) return null;
  return { recording: match, offsetMs: Math.max(0, strokeTimeMs - match.startedAtMs) };
}

/** Engine playback window for a recording at an audio position. */
export function inkPlaybackWindow(recording: VoiceRecording, positionMs: number) {
  const position = Number.isFinite(positionMs) ? Math.min(Math.max(0, positionMs), recording.durationMs) : 0;
  return {
    startMs: recording.startedAtMs,
    endMs: recording.startedAtMs + recording.durationMs,
    cursorMs: Math.round(recording.startedAtMs + position),
  };
}

/** m:ss, or h:mm:ss past an hour. */
export function formatDuration(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}

/**
 * Page and page-local point for a tap in viewport content coordinates (page
 * centered in the container, below `contentPadding`). Null outside every page.
 */
export function pagePointForContentTap(
  point: { x: number; y: number }, pageCount: number,
  layout: { pageWidth: number; pageHeight: number; contentPadding: number; containerWidth: number },
): { pageIndex: number; x: number; y: number } | null {
  const x = point.x - (layout.containerWidth - layout.pageWidth) / 2;
  const documentY = point.y - layout.contentPadding;
  if (![x, documentY].every(Number.isFinite) || !(layout.pageHeight > 0)) return null;
  if (x < 0 || x > layout.pageWidth || documentY < 0) return null;
  const pageIndex = Math.floor(documentY / layout.pageHeight);
  if (pageIndex >= pageCount) return null;
  return { pageIndex, x, y: documentY - pageIndex * layout.pageHeight };
}
