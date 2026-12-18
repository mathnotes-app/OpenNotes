// Apple Pencil gestures are not tied to a screen location, so in split view
// exactly one editor pane must act on them: the pane touched most recently,
// or the first open pane when none has been touched yet.

const panes: string[] = [];
let lastTouched: string | null = null;

export function registerPencilPane(key: string): () => void {
  panes.push(key);
  return () => {
    const index = panes.indexOf(key);
    if (index >= 0) panes.splice(index, 1);
    if (lastTouched === key) lastTouched = null;
  };
}

export function markPencilPane(key: string) {
  lastTouched = key;
}

export function isPencilPaneActive(key: string): boolean {
  if (lastTouched && panes.includes(lastTouched)) return lastTouched === key;
  return panes[0] === key;
}
