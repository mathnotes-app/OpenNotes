// Debounced, serialized runs of the PDF mirror over every enabled destination.
// Pure (timers injected) so scheduling and cancellation run under `node --test`.
import { createPromiseQueue } from '../../utils/promiseQueue.ts';
import {
  DestinationError, discardRendered, MirrorCancelled, recordDestinationError, syncDestination,
  type MirrorDestination, type MirrorEnv, type MirrorStatus, type RunContext,
} from './mirrorEngine.ts';

export interface DestinationSource {
  /** Stable key for status reporting, for example 'folder'. */
  slot: string;
  /** Opens the destination, or throws DestinationError (for example revoked access). */
  open(): Promise<MirrorDestination>;
  /** Manifest key to record an error under when open() fails. */
  errorKey(): Promise<string | null>;
}

export interface MirrorRunnerOptions {
  env: MirrorEnv;
  destinations(): Promise<DestinationSource[]>;
  debounceMs: number;
  setTimer(callback: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  onStatus(slot: string, status: MirrorStatus | 'syncing'): void;
}

export interface MirrorRunner {
  /** A library change: run after the debounce window. */
  schedule(): void;
  /** A note's body was saved: also stop rendering that note's stale PDF. */
  noteSaved(noteId: string): void;
  /** Run as soon as the current run (if any) finishes, retrying failed notes. */
  runNow(): Promise<void>;
  /** Cancel the current run, for example when a destination is turned off. */
  cancel(): void;
}

export function createMirrorRunner(options: MirrorRunnerOptions): MirrorRunner {
  const queue = createPromiseQueue();
  let timer: unknown = null;
  let generation = 0;
  let exporting: string | null = null;
  const failed = new Map<string, string>();

  async function runOnce(): Promise<void> {
    const mine = ++generation;
    const context: RunContext = { isCancelled: () => generation !== mine, rendered: new Map(), failed };
    const trackingEnv: MirrorEnv = {
      ...options.env,
      exportPdf: async (note, isCancelled) => {
        exporting = note.id;
        try { return await options.env.exportPdf(note, isCancelled); } finally { exporting = null; }
      },
    };
    try {
      for (const source of await options.destinations()) {
        if (context.isCancelled()) return;
        options.onStatus(source.slot, 'syncing');
        try {
          const destination = await source.open();
          options.onStatus(source.slot, await syncDestination(trackingEnv, destination, context));
        } catch (error) {
          if (error instanceof MirrorCancelled || context.isCancelled()) {
            // Reported by the run that replaces this one.
            return;
          }
          const code = error instanceof DestinationError ? error.code : 'io';
          const key = await source.errorKey().catch(() => null);
          if (key) options.onStatus(source.slot, await recordDestinationError(options.env, key, code));
          else options.onStatus(source.slot, { lastSyncAt: null, error: code, failedNotes: [], keptEdited: [], remaining: 0 });
        }
      }
    } finally {
      await discardRendered(options.env, context);
    }
  }

  function enqueueRun(): Promise<void> {
    return queue.enqueue(runOnce);
  }

  return {
    schedule() {
      if (timer !== null) options.clearTimer(timer);
      timer = options.setTimer(() => {
        timer = null;
        void enqueueRun();
      }, options.debounceMs);
    },
    noteSaved(noteId) {
      failed.delete(noteId);
      // The PDF being rendered is already out of date; never compete with writing.
      if (exporting === noteId) generation++;
      this.schedule();
    },
    runNow() {
      // An explicit sync retries notes that failed to render earlier.
      failed.clear();
      if (timer !== null) { options.clearTimer(timer); timer = null; }
      return enqueueRun();
    },
    cancel() {
      if (timer !== null) { options.clearTimer(timer); timer = null; }
      generation++;
    },
  };
}
