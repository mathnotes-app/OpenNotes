// Library change notifications for the PDF mirror. No imports, so the catalog
// and note storage can signal without an import cycle through the mirror.
export type MirrorSignal = { kind: 'library' } | { kind: 'noteSaved'; noteId: string };

const listeners = new Set<(signal: MirrorSignal) => void>();

export function onMirrorSignal(listener: (signal: MirrorSignal) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function emit(signal: MirrorSignal): void {
  for (const listener of listeners) {
    try {
      listener(signal);
    } catch (error) {
      if (__DEV__) console.warn('[mirrorSignals] listener failed', error);
    }
  }
}

/** Any catalog write: titles, folders, trash, moves. */
export function signalLibraryChanged(): void {
  emit({ kind: 'library' });
}

/** A note body reached disk. */
export function signalNoteSaved(noteId: string): void {
  emit({ kind: 'noteSaved', noteId });
}
