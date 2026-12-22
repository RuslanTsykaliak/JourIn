import { inOrder, isMoved } from '../domain/question';
import type { QuestionRepository } from '../ports/QuestionRepository';

/** Signed-in storage through /api/questions. */
export const httpQuestionRepository: QuestionRepository = {
  async load() {
    const response = await fetch('/api/questions');
    if (!response.ok) throw new Error(`Could not load questions (${response.status})`);
    const body = await response.json();
    if (!isMoved(body?.questions)) throw new Error('The server sent no question list');
    return inOrder(body.questions);
  },

  async save(questions) {
    const response = await fetch('/api/questions', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions }),
    });
    if (!response.ok) throw new Error(`Could not save questions (${response.status})`);
  },
};
