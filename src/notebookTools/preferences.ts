import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { t } from '../i18n';

type Options = { paper: 'auto' | 'light' | 'dark'; pull: boolean };
const key = '@notebook-display-v1';
let state: Options = { paper: 'auto', pull: false };
let read: Promise<void> | undefined;
let writes = Promise.resolve();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const snapshot = () => state;
function apply(next: Options) {
  state = next;
  listeners.forEach(listener => listener());
}
export function changeOptions(patch: Partial<Options>) {
  apply({ ...state, ...patch });
  const value = JSON.stringify(state);
  writes = writes.then(() => AsyncStorage.setItem(key, value)).catch(() => Alert.alert(t.notebookMenu.saveFailed, t.common.pleaseTryAgain));
}
export function useNotebookOptions(dark: boolean) {
  useEffect(() => {
    if (read) return;
    const initial = state;
    read = AsyncStorage.getItem(key).then(raw => {
      if (!raw || state !== initial) return;
      const value = JSON.parse(raw);
      apply({ paper: ['light', 'dark'].includes(value.paper) ? value.paper : 'auto', pull: value.pull === true });
    }).catch(() => Alert.alert(t.notebookMenu.readFailed, t.common.pleaseTryAgain));
  }, []);
  const options = useSyncExternalStore(subscribe, snapshot);
  return { ...options, darkPaper: options.paper === 'auto' ? dark : options.paper === 'dark' };
}
