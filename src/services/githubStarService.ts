import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  dismissGithubStar,
  earliestTimestamp,
  isGithubStarEligible,
  markGithubStarred,
  normalizeGithubStarState,
  recordOpenDay,
  type GithubStarState,
} from './githubStarPolicy';
import { OPEN_NOTES_LINKS, openExternalLink } from './externalLinks';
import { readRecordedFirstSeenAt } from './lifecycleService';
import { readPromptActivity } from './promptActivityService';
import { readReviewPromptSnapshot } from './reviewPromptService';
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

/** Counts today as an app-open day. Idempotent within a calendar day. */
export async function recordGithubStarAppOpen(): Promise<void> {
  await update(recordOpenDay);
}

/** Records today's open and applies every eligibility rule. */
export async function recordOpenAndCheckGithubStarPrompt(): Promise<boolean> {
  const [state, review, lifecycleFirstSeenAt, promptActivity] = await Promise.all([
    update(recordOpenDay),
    readReviewPromptSnapshot(),
    readRecordedFirstSeenAt(),
    readPromptActivity(),
  ]);
  return isGithubStarEligible({
    state,
    now: new Date(),
    firstLaunchAt: earliestTimestamp(state.firstOpenedAt, lifecycleFirstSeenAt),
    noteSaves: review.notesSaved,
    reviewRequestedAt: review.lastPromptedAt,
    promptActivity,
  });
}

/**
 * Opens the repository from the card or Settings. Only a successful open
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

export async function markGithubStarDone(): Promise<void> {
  await update(markGithubStarred);
}

export async function dismissGithubStarPrompt(): Promise<void> {
  await update(dismissGithubStar);
}
