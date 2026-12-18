// Posts domain: one post per entry, from the first attempt to the last. No React, Next or Prisma here.
import { isTooLongForAi } from './postPrompt';

/** After this many failed attempts in total, the page stops offering "Try again". */
export const MAX_FAILED_ATTEMPTS = 3;

/** `failed` counts the failed attempts so far. Whether the entry is saved is not part of this. */
export type PostState =
  /** Nothing asked yet: a guest, or an entry that is neither saved nor backed up. */
  | { kind: 'none' }
  | { kind: 'writing'; failed: number }
  | { kind: 'ready'; post: string }
  /** May be tried again. */
  | { kind: 'failed'; failed: number }
  /** Failed too often. */
  | { kind: 'unavailable' }
  | { kind: 'tooLong' };

/** How one attempt ended. */
export type PostOutcome =
  | { kind: 'post'; post: string }
  | { kind: 'too-long' }
  /** The same request would be refused again, so trying again cannot help. */
  | { kind: 'refused' }
  | { kind: 'failed' };

export const noPost: PostState = { kind: 'none' };

/**
 * The first attempt, or "Try again". `sentTexts`: the texts sent along with the prompt. Ask the AI only when this moves to `writing`: the same state comes back
 * when there is nothing to start, such as a post that is already finished.
 */
export function startWriting(state: PostState, prompt: string, sentTexts: string[] = []): PostState {
  if (state.kind === 'failed') return { kind: 'writing', failed: state.failed };
  if (state.kind !== 'none') return state;
  return isTooLongForAi(prompt, sentTexts) ? { kind: 'tooLong' } : { kind: 'writing', failed: 0 };
}

/** Only a post being written can finish. */
export function finishWriting(state: PostState, outcome: PostOutcome): PostState {
  if (state.kind !== 'writing') return state;
  if (outcome.kind === 'post') return { kind: 'ready', post: outcome.post };
  if (outcome.kind === 'too-long') return { kind: 'tooLong' };
  if (outcome.kind === 'refused') return { kind: 'unavailable' };
  const failed = state.failed + 1;
  return failed >= MAX_FAILED_ATTEMPTS ? { kind: 'unavailable' } : { kind: 'failed', failed };
}
