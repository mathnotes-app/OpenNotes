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
import { readRecordedFirstSeenAt } from './lifecycleService';
import { readPromptActivity } from './promptActivityService';
import { readReviewPromptSnapshot } from './reviewPromptService';
import { createPromiseQueue } from '../utils/promiseQueue';

const KEY = '@opennotes:githubStarPrompt:v1';
const stateQueue = createPromiseQueue();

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

/** Records today's open, then applies every eligibility rule. */
export async function isGithubStarPromptEligible(): Promise<boolean> {
  const state = await update(recordOpenDay);
  const [review, lifecycleFirstSeenAt, promptActivity] = await Promise.all([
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

export async function markGithubStarDone(): Promise<void> {
  await update(markGithubStarred);
}

export async function dismissGithubStarPrompt(): Promise<void> {
  await update(dismissGithubStar);
}
