/** @jest-environment node */
import { moveQuestions } from '@/modules/reflection/application/moveQuestions';
import type { QuestionStore, StoredQuestionsUser } from '@/modules/reflection/ports/QuestionStore';
import { DEFAULT_QUESTION_TITLES, questionsFromLegacy, toCustomTitles, ownQuestionIds, type Question } from '@/modules/reflection/domain/question';

/** An in-memory database of users with the same guarded write as the Prisma store. */
function fakeStore(users: StoredQuestionsUser[], failOn?: string) {
  const db = new Map(users.map(user => [user.id, structuredClone(user)]));
  const store: Pick<QuestionStore, 'users' | 'moveUser'> = {
    async *users() {
      for (const user of db.values()) yield structuredClone(user);
    },
    async moveUser(id, questions) {
      if (id === failOn) throw new Error('connection reset');
      const user = db.get(id)!;
      if (user.questions && user.questions.length > 0) return false;
      db.set(id, { ...user, questions: structuredClone(questions) });
      return true;
    },
  };
  return { store, db };
}

const ann: StoredQuestionsUser = {
  id: 'u1',
  questions: undefined,
  customTitles: { ...DEFAULT_QUESTION_TITLES, whatWentWell: 'Wins today', nextStep: '', customField_2_title: 'Reading?', customField_1_title: 'Exercise?', theme: 'dark' },
  additionalFields: ['customField_2', 'customField_1'],
};
const bob: StoredQuestionsUser = { id: 'u2', questions: [], customTitles: { whatILearned: 'Lessons' }, additionalFields: [] };
const cy: StoredQuestionsUser = { id: 'u3', questions: undefined, customTitles: null, additionalFields: null };

describe('moveQuestions', () => {
  it('Moved questions keep their titles and order', async () => {
    const { store, db } = fakeStore([ann, bob, cy]);
    const log = jest.fn();

    const counts = await moveQuestions(store, log);

    const moved = db.get('u1')!.questions as Question[];
    expect(moved.map(q => q.id)).toEqual([
      'whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep', 'timeJournaling', 'customField_2', 'customField_1',
    ]);
    expect(moved.map(q => q.title)).toEqual([
      'Wins today', 'What did I learn today?', 'What would I do differently?', '', 'Time Journaling', 'Reading?', 'Exercise?',
    ]);
    const { theme: _stray, ...titles } = ann.customTitles as Record<string, string>; // eslint-disable-line @typescript-eslint/no-unused-vars
    expect(toCustomTitles(moved)).toEqual(titles);
    expect(ownQuestionIds(moved)).toEqual(ann.additionalFields);
    expect(toCustomTitles(db.get('u2')!.questions as Question[]).whatILearned).toBe('Lessons');
    expect(toCustomTitles(db.get('u3')!.questions as Question[])).toEqual(DEFAULT_QUESTION_TITLES);
    // The old fields are not touched.
    expect(db.get('u1')!.customTitles).toEqual(ann.customTitles);
    expect(db.get('u1')!.additionalFields).toEqual(ann.additionalFields);
    expect(counts).toEqual({ scanned: 3, moved: 3, skipped: 0, questions: 17, strayKeys: 1, overCaps: 0 });
    expect(log).toHaveBeenLastCalledWith('Done: scanned=3 moved=3 skipped=0 questions=17 strayKeys=1 overCaps=0');
  });

  it('Running the move twice makes no copies', async () => {
    const { store, db } = fakeStore([ann, bob, cy]);
    await moveQuestions(store, jest.fn());
    const afterFirst = structuredClone([...db.values()]);

    const second = await moveQuestions(store, jest.fn());

    expect(second).toMatchObject({ scanned: 3, moved: 0, skipped: 3, questions: 0 });
    expect([...db.values()]).toEqual(afterFirst);
  });

  it('A user who saved questions in the app meanwhile is skipped, not overwritten', async () => {
    const { store, db } = fakeStore([ann]);
    const saved = questionsFromLegacy({ whatWentWell: 'Saved in the app' }, []);
    const users = store.users;
    store.users = async function* () {
      for await (const user of users()) {
        db.set(user.id, { ...db.get(user.id)!, questions: saved }); // the app writes after the read
        yield user;
      }
    };

    const counts = await moveQuestions(store, jest.fn());

    expect(counts).toMatchObject({ moved: 0, skipped: 1 });
    expect(db.get('u1')!.questions).toEqual(saved);
  });

  it("A failed move leaves the user's questions unchanged", async () => {
    const { store, db } = fakeStore([ann, bob, cy], 'u2');
    const log = jest.fn();

    await expect(moveQuestions(store, log)).rejects.toThrow('connection reset');

    expect(db.get('u1')!.questions).toEqual(questionsFromLegacy(ann.customTitles, ann.additionalFields));
    expect(db.get('u2')).toEqual(bob);
    expect(db.get('u3')).toEqual(cy);
    expect(log).toHaveBeenLastCalledWith('Stopped at an error. So far: scanned=2 moved=1 skipped=0 questions=7 strayKeys=1 overCaps=0');

    // A rerun carries on from where it stopped.
    const rerun = fakeStore([...db.values()]);
    expect(await moveQuestions(rerun.store, jest.fn())).toMatchObject({ moved: 2, skipped: 1 });
  });

  it('logs users whose questions the questions route would refuse', async () => {
    const odd: StoredQuestionsUser = { id: 'u4', questions: undefined, customTitles: {}, additionalFields: ['custom field!'] };
    const { store } = fakeStore([odd]);
    const log = jest.fn();

    expect(await moveQuestions(store, log)).toMatchObject({ moved: 1, overCaps: 1 });
    expect(log).toHaveBeenCalledWith('user u4: questions are over the caps of the questions route');
  });
});
