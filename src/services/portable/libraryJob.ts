// Progress and cancellation for a library export or import. Pure: loads under
// `node --test`. The progress panel subscribes; the service reports.

export type LibraryPhase = 'preparing' | 'notebooks' | 'finishing' | 'sharing';

export interface LibraryProgressState {
  phase: LibraryPhase;
  /** Notebooks completed so far, during the 'notebooks' phase. */
  done: number;
  total: number;
  /** Title of the notebook being worked on. */
  current: string;
}

export class LibraryCancelled extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'LibraryCancelled';
  }
}

export class LibraryJob {
  readonly started = Date.now();
  private state: LibraryProgressState = { phase: 'preparing', done: 0, total: 0, current: '' };
  private cancelHandlers = new Set<() => void>();
  private listeners = new Set<(state: LibraryProgressState) => void>();
  private stopped = false;

  get progress(): LibraryProgressState {
    return this.state;
  }

  get cancelled(): boolean {
    return this.stopped;
  }

  /** Throws LibraryCancelled once the user has cancelled. Call between steps. */
  check(): void {
    if (this.stopped) throw new LibraryCancelled();
  }

  report(next: Partial<LibraryProgressState>): void {
    this.check();
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener(this.state);
  }

  subscribe(listener: (state: LibraryProgressState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Registers work to interrupt on cancel (for example a native zip write). */
  onCancel(handler: () => void): () => void {
    this.cancelHandlers.add(handler);
    return () => this.cancelHandlers.delete(handler);
  }

  cancel(): void {
    if (this.stopped) return;
    this.stopped = true;
    for (const handler of this.cancelHandlers) {
      try {
        handler();
      } catch (error) {
        // Cancelling is best effort; the job still stops at its next check().
        console.warn('[libraryJob] cancel handler failed', error);
      }
    }
  }
}
