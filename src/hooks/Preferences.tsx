import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LAYOUT_VERSION, resolveLibraryLayout, type LibraryLayout } from '../utils/libraryLayoutPreference';
import { isDefaultPaper, type DefaultPaper } from '../utils/defaultPaper';
import type { InkPageDirection, InkSmoothingLevel } from '@mathnotes/mobile-ink';
import { DEFAULT_PAPER_SIZE, isPaperSizeKind, type PaperSizeKind } from '../utils/pageSize';
import { DEFAULT_PAGE_DIRECTION, DEFAULT_SMOOTHING, isPageDirection, isSmoothingLevel } from '../utils/inkPreferences';

export type Appearance = 'system' | 'light' | 'dark';
export type { LibraryLayout } from '../utils/libraryLayoutPreference';
export type { DefaultPaper } from '../utils/defaultPaper';
type Preferences = {
  appearance: Appearance;
  returnToPen: boolean;
  libraryLayout: LibraryLayout;
  holdToShape: boolean;
  keepScreenAwake: boolean;
  confirmTrash: boolean;
  defaultPaper: DefaultPaper;
  /** Page size for new notes. */
  defaultPageSize: PaperSizeKind;
  smoothing: InkSmoothingLevel;
  pageDirection: InkPageDirection;
};
type PreferencesContextValue = Preferences & {
  setAppearance: (value: Appearance) => void;
  setReturnToPen: (value: boolean) => void;
  setLibraryLayout: (value: LibraryLayout) => void;
  setHoldToShape: (value: boolean) => void;
  setKeepScreenAwake: (value: boolean) => void;
  setConfirmTrash: (value: boolean) => void;
  setDefaultPaper: (value: DefaultPaper) => void;
  setDefaultPageSize: (value: PaperSizeKind) => void;
  setSmoothing: (value: InkSmoothingLevel) => void;
  setPageDirection: (value: InkPageDirection) => void;
};

const KEY = '@opennotes:preferences';
const defaults: Preferences = {
  appearance: 'system', returnToPen: false, libraryLayout: 'columns', holdToShape: true,
  keepScreenAwake: false, confirmTrash: true, defaultPaper: 'ask', defaultPageSize: DEFAULT_PAPER_SIZE,
  smoothing: DEFAULT_SMOOTHING, pageDirection: DEFAULT_PAGE_DIRECTION,
};
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
// Stored values are only applied when they pass their key's check, so a
// corrupt or older file can never put an invalid value into the app.
const validators: { [K in Exclude<keyof Preferences, 'libraryLayout'>]: (value: unknown) => value is Preferences[K] } = {
  appearance: (value): value is Appearance => value === 'system' || value === 'light' || value === 'dark',
  returnToPen: isBoolean,
  holdToShape: isBoolean,
  keepScreenAwake: isBoolean,
  confirmTrash: isBoolean,
  defaultPaper: isDefaultPaper,
  defaultPageSize: isPaperSizeKind,
  smoothing: isSmoothingLevel,
  pageDirection: isPageDirection,
};
const noop = () => {};
const Context = createContext<PreferencesContextValue>({
  ...defaults, setAppearance: noop, setReturnToPen: noop, setLibraryLayout: noop, setHoldToShape: noop,
  setKeepScreenAwake: noop, setConfirmTrash: noop, setDefaultPaper: noop, setDefaultPageSize: noop, setSmoothing: noop, setPageDirection: noop,
});

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState(defaults);
  const current = useRef(defaults);
  const changed = useRef(new Set<keyof Preferences>());
  const hydrated = useRef(false);
  const writes = useRef<Promise<void>>(Promise.resolve());

  const persist = useCallback(() => {
    const next = JSON.stringify({ ...current.current, libraryLayoutVersion: LAYOUT_VERSION });
    writes.current = writes.current.catch(() => {}).then(() => AsyncStorage.setItem(KEY, next));
    void writes.current.catch(error => { if (__DEV__) console.warn('[Preferences] save failed', error); });
  }, []);

  useEffect(() => {
    let active = true;
    let migrateLayout = false;
    void AsyncStorage.getItem(KEY).then(raw => {
      if (!active || !raw) return;
      const stored: unknown = JSON.parse(raw);
      if (!stored || typeof stored !== 'object') return;
      const value = stored as Record<string, unknown> & { libraryLayoutVersion?: number };
      const next: Record<string, unknown> = { ...current.current };
      for (const key of Object.keys(validators) as Array<keyof typeof validators>) {
        if (!changed.current.has(key) && validators[key](value[key])) next[key] = value[key];
      }
      if (!changed.current.has('libraryLayout')) {
        // Earlier versions wrote the old grid default whenever any preference
        // changed. Move those installs to the new default once; subsequent
        // explicit layout choices are marked and preserved.
        const resolved = resolveLibraryLayout(value);
        migrateLayout = resolved.migrate;
        next.libraryLayout = resolved.layout;
      }
      current.current = next as Preferences;
      setPreferences(current.current);
    }).catch(error => { if (__DEV__) console.warn('[Preferences] load failed', error); }).finally(() => {
      if (!active) return;
      hydrated.current = true;
      if (changed.current.size || migrateLayout) persist();
    });
    return () => { active = false; };
  }, [persist]);

  const update = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    changed.current.add(key);
    const next = { ...current.current, [key]: value };
    current.current = next;
    setPreferences(next);
    if (hydrated.current) persist();
  }, [persist]);
  const value = useMemo<PreferencesContextValue>(() => ({
    ...preferences,
    setAppearance: next => update('appearance', next),
    setReturnToPen: next => update('returnToPen', next),
    setLibraryLayout: next => update('libraryLayout', next),
    setHoldToShape: next => update('holdToShape', next),
    setKeepScreenAwake: next => update('keepScreenAwake', next),
    setConfirmTrash: next => update('confirmTrash', next),
    setDefaultPaper: next => update('defaultPaper', next),
    setDefaultPageSize: next => update('defaultPageSize', next),
    setSmoothing: next => update('smoothing', next),
    setPageDirection: next => update('pageDirection', next),
  }), [preferences, update]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePreferences() { return useContext(Context); }
