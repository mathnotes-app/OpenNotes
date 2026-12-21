import { useEffect, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_PENCIL_SETTINGS,
  PENCIL_GESTURES,
  parsePencilSettings,
  pencilSettingsNeedRewrite,
  type PencilAction,
  type PencilGesture,
  type PencilSettings,
} from './pencilActions';
import { t } from '../i18n';

const KEY = '@opennotes:pencilActions:v1';
let settings: PencilSettings = DEFAULT_PENCIL_SETTINGS;
const changedGestures = new Set<PencilGesture>();
let hydration: Promise<void> | null = null;
let writes: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

function publish(next: PencilSettings) {
  settings = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function hydrate() {
  hydration ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      // A choice made before the stored value arrived wins for that gesture.
      const stored = parsePencilSettings(raw);
      const next = { ...stored };
      for (const gesture of PENCIL_GESTURES) {
        if (changedGestures.has(gesture)) next[gesture] = settings[gesture];
      }
      publish(next);
      // Values from removed gestures or actions are dropped from storage now,
      // not only the next time a setting changes.
      if (pencilSettingsNeedRewrite(raw)) {
        writes = writes.then(() => AsyncStorage.setItem(KEY, JSON.stringify(settings))).catch((error: unknown) => {
          if (__DEV__) console.warn('[PencilPreferences] migration failed', error);
        });
      }
    })
    .catch((error: unknown) => {
      if (__DEV__) console.warn('[PencilPreferences] load failed', error);
    });
  return hydration;
}

export function getPencilSettings(): PencilSettings {
  return settings;
}

export function setPencilAction(gesture: PencilGesture, action: PencilAction) {
  changedGestures.add(gesture);
  const previous = settings[gesture];
  publish({ ...settings, [gesture]: action });
  writes = writes
    .then(() => hydrate())
    .then(() => AsyncStorage.setItem(KEY, JSON.stringify(settings)))
    .catch(() => {
      if (settings[gesture] === action) publish({ ...settings, [gesture]: previous });
      Alert.alert(t.pencil.title, t.pencil.saveFailed);
    });
}

/** Starts loading stored settings; event handlers read them with getPencilSettings(). */
export function loadPencilSettings(): Promise<void> {
  return hydrate();
}

export function usePencilSettings(): PencilSettings {
  useEffect(() => {
    void hydrate();
  }, []);
  return useSyncExternalStore(subscribe, getPencilSettings);
}
