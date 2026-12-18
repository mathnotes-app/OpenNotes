import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  normalizePromptActivity,
  type PromptActivity,
  type PromptActivitySource,
} from './githubStarPolicy';
import { createPromiseQueue } from '../utils/promiseQueue';

/**
 * Local record of when each promotion was last shown or dismissed, so that
 * promotions never stack on the same calendar day. Nothing leaves the device.
 */
const KEY = '@opennotes:promptActivity:v1';
const stateQueue = createPromiseQueue();

async function readUnlocked(): Promise<PromptActivity> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return normalizePromptActivity(null);
  try {
    return normalizePromptActivity(JSON.parse(raw));
  } catch (error) {
    if (__DEV__) console.warn('[promptActivityService] invalid stored state', error);
    return normalizePromptActivity(null);
  }
}

export function readPromptActivity(): Promise<PromptActivity> {
  return stateQueue.enqueue(readUnlocked);
}

/** Never rejects: a failed write is logged and the promotion itself proceeds. */
export function recordPromptActivity(source: PromptActivitySource): Promise<void> {
  return stateQueue.enqueue(async () => {
    const activity = await readUnlocked();
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...activity, [source]: new Date().toISOString() }));
  }).catch((error) => {
    if (__DEV__) console.warn(`[promptActivityService] could not record ${source}`, error);
  });
}
