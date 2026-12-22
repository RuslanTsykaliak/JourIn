// Reflection domain: Focus rules. No React, Next, Prisma or browser APIs here.
// Runtime imports are relative `.ts` paths only: scripts/move-questions.ts loads this file with Node's
// native TypeScript, which can't resolve the `@/` alias.
import type { Question } from './question.ts';

/**
 * The questions with the focuses that are stored for them. The focuses that came with a save are ignored: a
 * tab opened earlier may hold old ones. A question that is not stored yet has no focus.
 */
export function keepFocuses(questions: Question[], stored: Question[]): Question[] {
  const byId = new Map(stored.map(question => [question.id, question.focuses]));
  return questions.map(question => ({ ...question, focuses: byId.get(question.id) ?? [] }));
}
