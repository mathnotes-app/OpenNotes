import { subscribePencilEvents, type PencilEvent } from './pencilInteraction';

// Apple Pencil gestures are not tied to a screen location, so in split view
// exactly one editor pane must act on them: the pane touched most recently,
// or the first open pane when none has been touched yet. This module owns the
// single native subscription and hands each event to that pane only.

type PencilHandler = (event: PencilEvent) => void;

const panes = new Map<string, PencilHandler>();
let lastTouched: string | null = null;
let unsubscribe: (() => void) | null = null;

function activeHandler(): PencilHandler | undefined {
  if (lastTouched && panes.has(lastTouched)) return panes.get(lastTouched);
  return panes.values().next().value;
}

export function registerPencilPane(key: string, handler: PencilHandler): () => void {
  panes.set(key, handler);
  unsubscribe ??= subscribePencilEvents((event) => activeHandler()?.(event));
  return () => {
    panes.delete(key);
    if (lastTouched === key) lastTouched = null;
    if (panes.size === 0 && unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

export function markPencilPane(key: string) {
  lastTouched = key;
}
