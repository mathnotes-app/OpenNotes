import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCatalog } from '../src/services/catalogStore.ts';
import {
  formatDuration, inkPlaybackWindow, normalizeRecordings, pagePointForContentTap, recordingFileName,
  recordingForStrokeTime,
} from '../src/utils/voiceNotes.ts';

const rec = (id, startedAtMs, durationMs) => ({ id, startedAtMs, durationMs });

test('recordings are validated, de-duplicated and sorted by start', () => {
  assert.equal(normalizeRecordings(undefined), undefined);
  assert.equal(normalizeRecordings([]), undefined);
  assert.deepEqual(normalizeRecordings([
    rec('b', 2000, 10), rec('a', 1000, 10), rec('a', 5000, 10),
    rec('bad/id', 1, 10), rec('zero', 0, 10), rec('long', 1, 11 * 3600_000), rec('frac', 1.5, 10), null,
  ]), [rec('a', 1000, 10), rec('b', 2000, 10)]);
  assert.equal(recordingFileName('a_1-B'), 'a_1-B.m4a');
  assert.throws(() => recordingFileName('../a'));
});

test('the catalog keeps valid recordings on a note', () => {
  const now = '2026-12-12T00:00:00.000Z';
  const catalog = parseCatalog(JSON.stringify({ folders: [], notes: [
    { id: 'n1', title: 'N', createdAt: now, updatedAt: now, recordings: [rec('r1', 1000, 500), rec('..', 1, 1)] },
    { id: 'n2', title: 'N', createdAt: now, updatedAt: now, recordings: 'nope' },
  ] }));
  assert.deepEqual(catalog.notes[0].recordings, [rec('r1', 1000, 500)]);
  assert.equal('recordings' in catalog.notes[1], false);
});

test('a stroke maps to the recording that was running and its audio offset', () => {
  const recordings = [rec('first', 1_000, 5_000), rec('second', 10_000, 2_000)];
  assert.deepEqual(recordingForStrokeTime(recordings, 3_500), { recording: recordings[0], offsetMs: 2_500 });
  assert.deepEqual(recordingForStrokeTime(recordings, 12_000), { recording: recordings[1], offsetMs: 2_000 });
  assert.equal(recordingForStrokeTime(recordings, 8_000), null);
  assert.equal(recordingForStrokeTime(undefined, 3_500), null);
  assert.equal(recordingForStrokeTime(recordings, Number.NaN), null);
});

test('the playback window follows the audio position, clamped to the recording', () => {
  const recording = rec('r', 1_000, 4_000);
  assert.deepEqual(inkPlaybackWindow(recording, 1_500), { startMs: 1_000, endMs: 5_000, cursorMs: 2_500 });
  assert.equal(inkPlaybackWindow(recording, -10).cursorMs, 1_000);
  assert.equal(inkPlaybackWindow(recording, 99_000).cursorMs, 5_000);
  assert.equal(inkPlaybackWindow(recording, Number.NaN).cursorMs, 1_000);
});

test('durations read as m:ss and h:mm:ss', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65_400), '1:05');
  assert.equal(formatDuration(3_725_000), '1:02:05');
  assert.equal(formatDuration(-5), '0:00');
});

test('a content tap maps to a page-local point on the page it hit', () => {
  const layout = { pageWidth: 820, pageHeight: 1061, contentPadding: 16, containerWidth: 1376 };
  const left = (1376 - 820) / 2;
  assert.deepEqual(pagePointForContentTap({ x: left + 10, y: 16 + 1061 + 20 }, 3, layout), { pageIndex: 1, x: 10, y: 20 });
  assert.equal(pagePointForContentTap({ x: left - 1, y: 100 }, 3, layout), null);
  assert.equal(pagePointForContentTap({ x: left + 10, y: 5 }, 3, layout), null);
  assert.equal(pagePointForContentTap({ x: left + 10, y: 16 + 3 * 1061 + 1 }, 3, layout), null);
});
