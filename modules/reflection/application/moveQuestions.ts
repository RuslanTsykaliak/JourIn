// Moves every user's questions from the old fields into User.questions. Used by scripts/move-questions.ts,
// which Node runs natively, so runtime imports are relative `.ts` paths only.
import { exceedsQuestionCaps, isMoved, questionsFromLegacy, strayTitleKeys } from '../domain/question.ts';
import type { QuestionStore } from '../ports/QuestionStore.ts';

export type MoveCounts = {
  /** Users read. */
  scanned: number;
  /** Users whose questions were written. */
  moved: number;
  /** Users who already had questions (moved before, or saved by the app meanwhile). */
  skipped: number;
  /** Questions written, over all moved users. */
  questions: number;
  /** Old `customTitles` keys that are not question titles; they are not carried over. */
  strayKeys: number;
  /** Users whose questions the questions route would refuse (too many, an odd id, a very long title). */
  overCaps: number;
};

export type MoveLog = (line: string) => void;

const summary = (counts: MoveCounts) =>
  Object.entries(counts).map(([name, value]) => `${name}=${value}`).join(' ');

/**
 * One user at a time, each with one guarded single-document write, so a user is never half-written.
 * Running it again moves only users who still have no questions. At the first error it logs the counts so
 * far and rejects; users already done stay done and a rerun carries on.
 */
export async function moveQuestions(store: Pick<QuestionStore, 'users' | 'moveUser'>, log: MoveLog): Promise<MoveCounts> {
  const counts: MoveCounts = { scanned: 0, moved: 0, skipped: 0, questions: 0, strayKeys: 0, overCaps: 0 };
  try {
    for await (const user of store.users()) {
      counts.scanned += 1;
      if (isMoved(user.questions)) {
        counts.skipped += 1;
        continue;
      }
      const questions = questionsFromLegacy(user.customTitles, user.additionalFields);
      counts.strayKeys += strayTitleKeys(user.customTitles);
      if (exceedsQuestionCaps(questions)) {
        counts.overCaps += 1;
        log(`user ${user.id}: questions are over the caps of the questions route`);
      }
      if (await store.moveUser(user.id, questions)) {
        counts.moved += 1;
        counts.questions += questions.length;
      } else {
        counts.skipped += 1;
      }
    }
  } catch (error) {
    log(`Stopped at an error. So far: ${summary(counts)}`);
    throw error;
  }
  log(`Done: ${summary(counts)}`);
  return counts;
}
