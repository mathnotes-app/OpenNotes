import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  dismissGithubStar,
  markGithubStarred,
  normalizeGithubStarState,
  recordOpenDay,
  type GithubStarState,
} from './githubStarPolicy';
import { OPEN_NOTES_LINKS, openExternalLink } from './externalLinks';
import { createPromiseQueue } from '../utils/promiseQueue';

const KEY = '@opennotes:githubStarPrompt:v1';
const stateQueue = createPromiseQueue();
let openingGithub = false;

async function readUnlocked(): Promise<GithubStarState> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return normalizeGithubStarState(null);
  try {
    return normalizeGithubStarState(JSON.parse(raw));
  } catch (error) {
    if (__DEV__) console.warn('[githubStarService] invalid stored state', error);
    return normalizeGithubStarState(null);
  }
}

async function update(transition: (state: GithubStarState, now: Date) => GithubStarState): Promise<GithubStarState> {
  return stateQueue.enqueue(async () => {
    const state = await readUnlocked();
    const next = transition(state, new Date());
    if (next !== state) await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return next;
  });
}

/** Counts today as an app-open day (idempotent within a calendar day) and returns the state. */
export async function recordGithubStarAppOpen(): Promise<GithubStarState> {
  return update(recordOpenDay);
}

/**
 * Opens the repository from the card or the heart sheet. Only a successful open
 * counts as starred; openExternalLink already alerts when it fails. Resolves
 * false when the link did not open or another open is in flight.
 */
export async function openGithubToStar(source: string): Promise<boolean> {
  if (openingGithub) return false;
  openingGithub = true;
  try {
    if (!(await openExternalLink(OPEN_NOTES_LINKS.github, source))) return false;
    try {
      await markGithubStarDone();
    } catch (error) {
      if (__DEV__) console.warn('[githubStarService] could not save starred', error);
    }
    return true;
  } finally {
    openingGithub = false;
  }
}

async function markGithubStarDone(): Promise<void> {
  await update(markGithubStarred);
}

/** The card's close button: the request is never made again. */
export async function dismissGithubStarPrompt(): Promise<void> {
  await update(dismissGithubStar);
}
