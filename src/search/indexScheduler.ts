import { AppState } from 'react-native';
import type { SerializedNotebookData } from '@mathnotes/mobile-ink';
import { getNote, listAllMetadata, readNoteBody, subscribeToBodySaves } from '../services/notesRepo';
import { pageLayout, resolvePageSize } from '../utils/pageSize';
import { isIndexComplete, type NoteSearchIndex } from './indexModel';
import { deleteIndex, listIndexedNoteIds, loadIndex } from './indexStore';
import { indexNote, type IndexRunResult } from './noteIndexer';
import { isSearchAvailable, recognizerId } from './searchNative';

/**
 * Decides when notes are indexed. One note at a time, in the background:
 *  - an open note is indexed a few seconds after each save, from the data
 *    that was saved, so the body is not read and parsed again;
 *  - closing it cancels its run (finished pages are kept);
 *  - other notes are backfilled only while no note is open, so indexing
 *    never competes with drawing;
 *  - everything stops while the app is in the background.
 */

type Listener = (index: NoteSearchIndex) => void;

/** After an autosave, wait for the writing to pause before indexing. */
const EDITOR_DEBOUNCE_MS = 3000;
/** Pauses between pages keep the average CPU load low. */
const EDITOR_PAGE_DELAY_MS = 300;
const BACKFILL_PAGE_DELAY_MS = 600;

const openNotes = new Map<string, number>();
const editorQueue: string[] = [];
const backfillQueue: string[] = [];
const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** The latest saved body of each open note. */
const savedBodies = new Map<string, SerializedNotebookData>();
/** Notes whose last run failed, by the updatedAt that failed: not retried until edited. */
const failed = new Map<string, string>();
const listeners = new Set<Listener>();
/**
 * Notes whose saved index is complete, by `recognizer|noteUpdatedAt`. Lets a
 * library visit skip re-reading index files that are known to be current.
 */
const completeIndexes = new Map<string, string>();
let running: { noteId: string; cancelled: boolean } | null = null;
let active = AppState.currentState === 'active';

subscribeToBodySaves((noteId, data) => {
  if (!openNotes.has(noteId)) return;
  savedBodies.set(noteId, data);
  requestNoteIndex(noteId);
});

AppState.addEventListener('change', state => {
  active = state === 'active';
  if (!active && running) running.cancelled = true;
  if (active) pump();
});

const activityListeners = new Set<(busy: boolean) => void>();
let lastBusy = false;

/** True while any note is being indexed or waits to be. */
export function isIndexingBusy(): boolean {
  return Boolean(running) || editorQueue.length > 0 || backfillQueue.length > 0;
}

function publishActivity() {
  const busy = isIndexingBusy();
  if (busy === lastBusy) return;
  lastBusy = busy;
  activityListeners.forEach(listener => listener(busy));
}

export function subscribeToIndexingActivity(listener: (busy: boolean) => void): () => void {
  activityListeners.add(listener);
  return () => activityListeners.delete(listener);
}

export function subscribeToIndexUpdates(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function indexKey(recognizer: string, noteUpdatedAt: string): string {
  return `${recognizer}|${noteUpdatedAt}`;
}

function rememberIndex(index: NoteSearchIndex) {
  if (isIndexComplete(index)) completeIndexes.set(index.noteId, indexKey(index.recognizer, index.noteUpdatedAt));
  else completeIndexes.delete(index.noteId);
}

function publish(index: NoteSearchIndex) {
  rememberIndex(index);
  listeners.forEach(listener => listener(index));
}

function nextNoteId(): string | null {
  const editorNote = editorQueue.shift();
  if (editorNote) return editorNote;
  if (openNotes.size) return null;
  return backfillQueue.shift() ?? null;
}

async function noteData(noteId: string): Promise<SerializedNotebookData | null> {
  const saved = savedBodies.get(noteId);
  if (saved) return saved;
  const body = await readNoteBody(noteId);
  return body.kind === 'ok' ? body.data : null;
}

async function runIndex(noteId: string, run: { cancelled: boolean }): Promise<IndexRunResult | null> {
  const [note, data] = await Promise.all([getNote(noteId), noteData(noteId)]);
  if (!note) {
    completeIndexes.delete(noteId);
    await deleteIndex(noteId);
    return null;
  }
  if (!data || failed.get(noteId) === note.updatedAt) return null;
  const editor = openNotes.has(noteId);
  const result = await indexNote({
    id: noteId,
    updatedAt: note.updatedAt,
    backgroundType: note.backgroundType,
    pdfUri: note.pdfUri,
    data,
    // The note's own page geometry, the same the editor lays its pages out with.
    pageSize: pageLayout(resolvePageSize(note.pageSize)),
  }, {
    isCancelled: () => run.cancelled || (!editor && openNotes.size > 0),
    pageDelayMs: editor ? EDITOR_PAGE_DELAY_MS : BACKFILL_PAGE_DELAY_MS,
    onProgress: publish,
  });
  if (result.failedPages) failed.set(noteId, note.updatedAt);
  else failed.delete(noteId);
  if (result.index) publish(result.index);
  if (__DEV__) {
    console.log(`[search] ${noteId}: ${result.recognizedPages} pages in ${result.busyMs} ms` +
      `${result.failedPages ? `, ${result.failedPages} failed` : ''}${result.cancelled ? ', cancelled' : ''}`);
  }
  return result;
}

function pump() {
  const noteId = running || !active || !isSearchAvailable() ? null : nextNoteId();
  if (!noteId) {
    publishActivity();
    return;
  }
  const run = { noteId, cancelled: false };
  running = run;
  publishActivity();
  runIndex(noteId, run)
    .then(result => {
      // A backfill run interrupted by an opened note goes back in line.
      if (result?.cancelled && !openNotes.has(noteId) && !backfillQueue.includes(noteId)) backfillQueue.unshift(noteId);
    })
    .catch(error => {
      if (__DEV__) console.warn('[search] indexing failed', noteId, error);
    })
    .finally(() => {
      running = null;
      pump();
    });
}

/** The editor opened a note: index it now and pause library backfill. */
export function noteOpened(noteId: string): void {
  openNotes.set(noteId, (openNotes.get(noteId) ?? 0) + 1);
  if (running && running.noteId !== noteId && !openNotes.has(running.noteId)) running.cancelled = true;
  requestNoteIndex(noteId, 0);
}

/** The editor closed a note: cancel its indexing; backfill finishes it later. */
export function noteClosed(noteId: string): void {
  const count = (openNotes.get(noteId) ?? 0) - 1;
  if (count > 0) {
    openNotes.set(noteId, count);
    return;
  }
  openNotes.delete(noteId);
  savedBodies.delete(noteId);
  const timer = debounceTimers.get(noteId);
  if (timer) clearTimeout(timer);
  debounceTimers.delete(noteId);
  const queued = editorQueue.indexOf(noteId);
  if (queued >= 0) editorQueue.splice(queued, 1);
  if (running?.noteId === noteId) running.cancelled = true;
  if (!backfillQueue.includes(noteId)) backfillQueue.push(noteId);
  pump();
}

/** Called after an autosave; repeated calls within the debounce coalesce. */
export function requestNoteIndex(noteId: string, debounceMs = EDITOR_DEBOUNCE_MS): void {
  const previous = debounceTimers.get(noteId);
  if (previous) clearTimeout(previous);
  debounceTimers.set(noteId, setTimeout(() => {
    debounceTimers.delete(noteId);
    if (!openNotes.has(noteId)) return;
    // A run in progress uses the body it read; queue another for the new save.
    if (!editorQueue.includes(noteId)) editorQueue.push(noteId);
    pump();
  }, debounceMs));
}

/**
 * Queues every note whose index is missing, incomplete, outdated or from
 * another recognizer, and removes indexes of notes that no longer exist.
 */
export async function scheduleLibraryBackfill(): Promise<void> {
  if (!isSearchAvailable()) return;
  const [notes, indexed, recognizer] = await Promise.all([listAllMetadata(), listIndexedNoteIds(), recognizerId()]);
  const live = new Set(notes.map(note => note.id));
  for (const noteId of indexed) {
    if (live.has(noteId)) continue;
    completeIndexes.delete(noteId);
    await deleteIndex(noteId);
  }
  const indexedIds = new Set(indexed);
  const stale: string[] = [];
  for (const note of [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))) {
    const current = indexKey(recognizer, note.updatedAt);
    if (indexedIds.has(note.id) && completeIndexes.get(note.id) === current) continue;
    const index = indexedIds.has(note.id) ? await loadIndex(note.id) : null;
    if (index) rememberIndex(index);
    if (completeIndexes.get(note.id) !== current) stale.push(note.id);
  }
  for (const noteId of stale) if (!backfillQueue.includes(noteId)) backfillQueue.push(noteId);
  pump();
}
