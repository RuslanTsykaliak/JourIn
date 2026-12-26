// Server-side question storage. Shared by app/api/questions and scripts/move-questions.ts, so it takes the
// Prisma client as an argument and has relative `.ts` runtime imports only (Node runs the script natively).
import type { Prisma, PrismaClient } from '@/app/generated/prisma/client';
import { inOrder, isMoved, ownQuestionIds, questionsFromLegacy, toCustomTitles, type Question } from '../domain/question.ts';
import { applyFocusChanges, changesFocusList, withoutUnknownFocuses, type Focus, type QuestionsAndFocuses } from '../domain/focus.ts';
import { addTemplates } from '../domain/templates.ts';
import type { QuestionStore } from '../ports/QuestionStore.ts';

type UserClient = Pick<PrismaClient, 'user'>;

const PAGE_SIZE = 100;
const questionFields = { questions: true, customTitles: true, additionalFields: true } as const;

/** Only the Question fields, in order: nothing else from the request is ever stored. */
const toStored = (questions: Question[]): Question[] =>
  inOrder(questions).map(({ id, title, isDefault, order, focuses }) => ({ id, title, isDefault, order, focuses }));

/** Only the Focus fields. Users from before US055 have none. */
const toFocuses = (focuses: Focus[] | null | undefined): Focus[] => (focuses ?? []).map(({ id, name }) => ({ id, name }));

const MAX_TEMPLATE_ATTEMPTS = 3;

/**
 * Writes only to a user without the Templates. False when another request is adding them, or just did: read the
 * user again, so nothing is stored over them. MongoDB refuses one of two writes at the same moment.
 * @param attempt the number of this try; after the last one it throws.
 */
export async function updateWithoutTemplates(
  prisma: UserClient,
  userId: string,
  data: Prisma.UserUpdateManyMutationInput,
  attempt: number
): Promise<boolean> {
  try {
    const { count } = await prisma.user.updateMany({
      where: { id: userId, OR: [{ templatesAdded: { isSet: false } }, { templatesAdded: null }] },
      data,
    });
    if (count === 0 && attempt > MAX_TEMPLATE_ATTEMPTS) throw new Error('The user changes all the time');
    return count > 0;
  } catch (error) {
    if (attempt >= MAX_TEMPLATE_ATTEMPTS) throw error;
    await new Promise(resolve => setTimeout(resolve, 100));
    return false;
  }
}

type LoadedUser = { data: QuestionsAndFocuses; moved: boolean; templatesAdded: boolean };

export function prismaQuestionStore(prisma: UserClient): QuestionStore {
  async function read(userId: string): Promise<LoadedUser | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { ...questionFields, focuses: true, templatesAdded: true },
    });
    if (!user) return null;
    const moved = isMoved(user.questions);
    const questions = moved ? toStored(user.questions) : questionsFromLegacy(user.customTitles, user.additionalFields);
    return {
      data: withoutUnknownFocuses({ questions, focuses: toFocuses(user.focuses) }),
      moved,
      templatesAdded: user.templatesAdded === true,
    };
  }

  /**
   * Adds the Templates once, in one update that only a user without them gets. It appends (`push`), so an edit
   * saved since the read stays.
   */
  async function storeTemplates(userId: string, { data, moved }: LoadedUser, attempt: number): Promise<void> {
    const next = addTemplates(data);
    const questions = toStored(next.questions);
    const newFocuses = next.focuses.slice(data.focuses.length);
    const update = {
      questions: moved ? { push: questions.slice(data.questions.length) } : { set: questions },
      focuses: data.focuses.length > 0 ? { push: newFocuses } : { set: newFocuses },
      customTitles: toCustomTitles(questions),
      additionalFields: ownQuestionIds(questions),
      templatesAdded: true,
    };
    await updateWithoutTemplates(prisma, userId, update, attempt);
  }

  return {
    async load(userId) {
      for (let attempt = 1; ; attempt += 1) {
        const user = await read(userId);
        if (!user || user.templatesAdded) return user && user.data;
        // Never a list without the Templates: the page would drop text typed in one. It counts as a failed load.
        if (attempt > MAX_TEMPLATE_ATTEMPTS) throw new Error('The templates are still missing');
        await storeTemplates(userId, user, attempt);
      }
    },

    async save(userId, questions, changes) {
      for (let attempt = 1; ; attempt += 1) {
        // Read first: only `changes` may change a focus or a tick, never the questions of the request (US055).
        const user = await prisma.user.findUnique({ where: { id: userId }, select: { questions: true, focuses: true, templatesAdded: true } });
        const next = applyFocusChanges({ questions: user?.questions ?? [], focuses: toFocuses(user?.focuses) }, questions, changes);
        const stored = toStored(next.questions);
        const data = {
          questions: { set: stored },
          ...(changes && changesFocusList(changes) && { focuses: { set: next.focuses } }),
          // Mirror until the removal story, so a rollback to the old code still sees every edit.
          customTitles: toCustomTitles(stored),
          additionalFields: ownQuestionIds(stored),
        };
        if (!user || user.templatesAdded) await prisma.user.update({ where: { id: userId }, data, select: { id: true } });
        else if (!(await updateWithoutTemplates(prisma, userId, data, attempt))) continue;
        return { questions: stored, focuses: next.focuses };
      }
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
