// Server-side question storage. Shared by app/api/questions and scripts/move-questions.ts, so it takes the
// Prisma client as an argument and has relative `.ts` runtime imports only (Node runs the script natively).
import type { PrismaClient } from '@/app/generated/prisma/client';
import { inOrder, isMoved, ownQuestionIds, questionsFromLegacy, toCustomTitles, type Question } from '../domain/question.ts';
import { keepFocuses } from '../domain/focus.ts';
import type { QuestionStore } from '../ports/QuestionStore.ts';

type UserClient = Pick<PrismaClient, 'user'>;

const PAGE_SIZE = 100;
const questionFields = { questions: true, customTitles: true, additionalFields: true } as const;

/** Only the Question fields, in order: nothing else from the request is ever stored. */
const toStored = (questions: Question[]): Question[] =>
  inOrder(questions).map(({ id, title, isDefault, order, focuses }) => ({ id, title, isDefault, order, focuses }));

export function prismaQuestionStore(prisma: UserClient): QuestionStore {
  return {
    async load(userId) {
      const user = await prisma.user.findUnique({ where: { id: userId }, select: questionFields });
      if (!user) return null;
      return isMoved(user.questions) ? toStored(user.questions) : questionsFromLegacy(user.customTitles, user.additionalFields);
    },

    async save(userId, questions) {
      // Read first: a save never changes a question's focuses, whatever the request says (US055).
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { questions: true } });
      const stored = toStored(keepFocuses(questions, user?.questions ?? []));
      await prisma.user.update({
        where: { id: userId },
        data: {
          questions: { set: stored },
          // Mirror until the removal story, so a rollback to the old code still sees every edit.
          customTitles: toCustomTitles(stored),
          additionalFields: ownQuestionIds(stored),
        },
        select: { id: true },
      });
      return stored;
    },

    async *users() {
      let cursor: string | undefined;
      for (;;) {
        const page = await prisma.user.findMany({
          select: { id: true, ...questionFields },
          orderBy: { id: 'asc' },
          take: PAGE_SIZE,
          ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        });
        yield* page;
        if (page.length < PAGE_SIZE) return;
        cursor = page[page.length - 1].id;
      }
    },

    async moveUser(userId, questions) {
      // Guarded single-document update: a user who already has questions (moved, or saved by the app
      // meanwhile) is never overwritten, so a second run makes no copies.
      const { count } = await prisma.user.updateMany({
        where: { id: userId, OR: [{ questions: { isSet: false } }, { questions: { isEmpty: true } }] },
        data: { questions: { set: toStored(questions) } },
      });
      return count === 1;
    },
  };
}
