import { useSyncExternalStore } from 'react';

/**
 * The library search query, shared by every mounted library screen. Closing a
 * note can leave an earlier library screen in the navigation stack; with one
 * query they all agree, so a search cleared in one cannot reappear in another.
 * It lives for the app session and is not saved.
 */
let query = '';
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getQuery(): string {
  return query;
}

function setQuery(next: string): void {
  if (next === query) return;
  query = next;
  listeners.forEach(listener => listener());
}

export function useLibraryQuery(): [string, (next: string) => void] {
  return [useSyncExternalStore(subscribe, getQuery, getQuery), setQuery];
}
