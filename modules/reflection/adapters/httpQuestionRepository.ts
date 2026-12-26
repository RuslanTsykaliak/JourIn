import { withTimeout } from '@/modules/shared/adapters/withTimeout';
import { withoutUnknownFocuses } from '../domain/focus';
import { inOrder, isMoved } from '../domain/question';
import type { QuestionRepository } from '../ports/QuestionRepository';

/** How long one save may take. The next save waits for it, so it may never hang. */
export const QUESTION_SAVE_TIMEOUT_MS = 15_000;

/** Signed-in storage through /api/questions. */
export const httpQuestionRepository: QuestionRepository = {
  async load() {
    const response = await fetch('/api/questions');
    if (!response.ok) throw new Error(`Could not load questions (${response.status})`);
    const body = await response.json();
    if (!isMoved(body?.questions)) throw new Error('The server sent no question list');
    return withoutUnknownFocuses({
      questions: inOrder(body.questions),
      focuses: Array.isArray(body.focuses) ? body.focuses : [], // a server from before US055 sends none
    });
  },

  async save({ questions }, changes, expectedUserId) {
    const response = await withTimeout(
      QUESTION_SAVE_TIMEOUT_MS,
      signal =>
        fetch('/api/questions', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questions, ...(changes && { focusChanges: changes }), ...(expectedUserId && { expectedUserId }) }),
          signal,
        }),
      () => new Error('The server did not answer in time')
    );
    if (!response.ok) throw new Error(`Could not save questions (${response.status})`);
  },
};
