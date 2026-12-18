/**
 * Pure state transitions for the editor's note tabs. Kept free of React and
 * storage so persistence and pruning rules are unit tested directly.
 */

export const MAX_NOTE_TABS = 12;
export const TABS_STORAGE_VERSION = 1;

export interface NoteTab {
  id: string;
  /** Epoch ms of the last time this tab was the active note. */
  lastActiveAt: number;
}

export interface NoteTabsState {
  tabs: NoteTab[];
}

export const EMPTY_TABS: NoteTabsState = { tabs: [] };

// Tab ids become route params and then file names, so stored values are held
// to the note id alphabet (the same rule as iCloud notebook files).
const NOTE_ID = /^[A-Za-z0-9_-]{1,120}$/;

/**
 * Activates a note's tab, adding it after the currently active tab when it is
 * new. When the strip is full, the least recently active tab other than the
 * one being opened is dropped.
 */
export function openTab(
  state: NoteTabsState,
  id: string,
  now: number,
  activeId: string | null = null,
  max = MAX_NOTE_TABS,
): NoteTabsState {
  if (!id) return state;
  const existing = state.tabs.findIndex(tab => tab.id === id);
  if (existing >= 0) {
    if (state.tabs[existing].lastActiveAt === now) return state;
    const tabs = state.tabs.slice();
    tabs[existing] = { id, lastActiveAt: now };
    return { tabs };
  }
  const anchor = activeId ? state.tabs.findIndex(tab => tab.id === activeId) : -1;
  const insertAt = anchor >= 0 ? anchor + 1 : state.tabs.length;
  let tabs = [...state.tabs.slice(0, insertAt), { id, lastActiveAt: now }, ...state.tabs.slice(insertAt)];
  while (tabs.length > Math.max(1, max)) {
    let oldest = -1;
    for (let index = 0; index < tabs.length; index += 1) {
      if (tabs[index].id === id) continue;
      if (oldest < 0 || tabs[index].lastActiveAt < tabs[oldest].lastActiveAt) oldest = index;
    }
    if (oldest < 0) break;
    tabs = tabs.filter((_, index) => index !== oldest);
  }
  return { tabs };
}

/** Removes a tab. Returns the same state object when the tab is absent. */
export function closeTab(state: NoteTabsState, id: string): NoteTabsState {
  if (!state.tabs.some(tab => tab.id === id)) return state;
  return { tabs: state.tabs.filter(tab => tab.id !== id) };
}

/**
 * The tab to show after closing `id`: its right neighbour, else its left
 * neighbour, else null (no other tab is open).
 */
export function neighbourAfterClose(state: NoteTabsState, id: string): string | null {
  const index = state.tabs.findIndex(tab => tab.id === id);
  if (index < 0) return null;
  return state.tabs[index + 1]?.id ?? state.tabs[index - 1]?.id ?? null;
}

/**
 * Drops tabs whose notes no longer exist or were moved to Trash. `keep` is
 * never dropped: it is the note currently on screen, which the editor itself
 * resolves (and which may have been created after the catalog was read).
 */
export function pruneTabs(state: NoteTabsState, liveIds: ReadonlySet<string>, keep: string | null = null): NoteTabsState {
  const tabs = state.tabs.filter(tab => tab.id === keep || liveIds.has(tab.id));
  return tabs.length === state.tabs.length ? state : { tabs };
}

export function serializeTabs(state: NoteTabsState): string {
  return JSON.stringify({ version: TABS_STORAGE_VERSION, tabs: state.tabs });
}

/** Parses stored tabs, discarding malformed or duplicate entries. */
export function parseTabs(raw: string | null | undefined): NoteTabsState {
  if (!raw) return EMPTY_TABS;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY_TABS;
  }
  if (!value || typeof value !== 'object') return EMPTY_TABS;
  const stored = (value as { version?: unknown; tabs?: unknown });
  if (stored.version !== TABS_STORAGE_VERSION || !Array.isArray(stored.tabs)) return EMPTY_TABS;
  const seen = new Set<string>();
  const tabs: NoteTab[] = [];
  for (const entry of stored.tabs) {
    if (!entry || typeof entry !== 'object') continue;
    const { id, lastActiveAt } = entry as { id?: unknown; lastActiveAt?: unknown };
    if (typeof id !== 'string' || !NOTE_ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    tabs.push({ id, lastActiveAt: typeof lastActiveAt === 'number' && Number.isFinite(lastActiveAt) ? lastActiveAt : 0 });
  }
  return { tabs: tabs.slice(0, MAX_NOTE_TABS) };
}
