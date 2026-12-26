/** @jest-environment node */
import { prismaQuestionStore } from '@/modules/reflection/adapters/prismaQuestionStore';
import { questionsFromLegacy, toCustomTitles, withTitle, type Question } from '@/modules/reflection/domain/question';
import { focusChanges, withoutFocus, withTicks, type Focus, type QuestionsAndFocuses } from '@/modules/reflection/domain/focus';
import { addTemplates, unusedTemplateQuestions } from '@/modules/reflection/domain/templates';

function fakePrisma() {
  return {
    user: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  };
}
type FakePrisma = ReturnType<typeof fakePrisma>;
const storeOf = (prisma: FakePrisma) => prismaQuestionStore(prisma as unknown as Parameters<typeof prismaQuestionStore>[0]);

describe('prismaQuestionStore (used by the move script)', () => {
  it('reads every user page by page, by id', async () => {
    const prisma = fakePrisma();
    const page1 = Array.from({ length: 100 }, (_, i) => ({ id: `u${String(i).padStart(3, '0')}`, questions: [] }));
    prisma.user.findMany.mockResolvedValueOnce(page1).mockResolvedValueOnce([{ id: 'u100', questions: [] }]);

    const ids: string[] = [];
    for await (const user of storeOf(prisma).users()) ids.push(user.id);

    expect(ids).toHaveLength(101);
    const select = { id: true, questions: true, customTitles: true, additionalFields: true };
    expect(prisma.user.findMany).toHaveBeenNthCalledWith(1, { select, orderBy: { id: 'asc' }, take: 100 });
    expect(prisma.user.findMany).toHaveBeenNthCalledWith(2, { select, orderBy: { id: 'asc' }, take: 100, cursor: { id: 'u099' }, skip: 1 });
  });

  it('writes a user only while they have no questions, in one guarded update', async () => {
    const prisma = fakePrisma();
    const questions = questionsFromLegacy(null, ['customField_1']);
    prisma.user.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const store = storeOf(prisma);

    expect(await store.moveUser('u1', questions)).toBe(true);
    expect(await store.moveUser('u1', questions)).toBe(false);
    expect(prisma.user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1', OR: [{ questions: { isSet: false } }, { questions: { isEmpty: true } }] },
      data: { questions: { set: questions } },
    });
  });
});

type User = {
  id: string; questions?: Question[]; focuses?: Focus[]; customTitles?: unknown; additionalFields?: unknown; templatesAdded?: boolean | null;
};
type ListUpdate = { set?: unknown[]; push?: unknown[] };

/** One user in memory, with the few Prisma calls the store uses. Every call is one step, like in MongoDB. */
function fakeDatabase(user: User) {
  const apply = (data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) {
      const list = value as ListUpdate | null;
      const old = ((user as Record<string, unknown>)[key] as unknown[]) ?? [];
      const next = key === 'questions' || key === 'focuses' ? (list!.set ?? [...old, ...list!.push!]) : value;
      (user as Record<string, unknown>)[key] = structuredClone(next);
    }
  };
  const read = async () => structuredClone({ ...user, questions: user.questions ?? [], focuses: user.focuses ?? [], templatesAdded: user.templatesAdded ?? null });
  const prisma = fakePrisma();
  prisma.user.findUnique.mockImplementation(read);
  prisma.user.update.mockImplementation(async ({ data }) => apply(data));
  prisma.user.updateMany.mockImplementation(async ({ data }) => {
    if (user.templatesAdded) return { count: 0 };
    apply(data);
    return { count: 1 };
  });
  return { prisma, store: storeOf(prisma), user };
}

describe("an account's Templates", () => {
  const MINE = { id: 'focus_1', name: 'Leadership' };
  const own = withTicks(withTitle(questionsFromLegacy({ customField_1_title: 'Exercise?' }, ['customField_1']), 'nextStep', 'Next?'), 'customField_1', [MINE.id]);
  const moved = (): User => ({ id: 'u1', questions: structuredClone(own), focuses: [MINE] });
  const T1 = 'customField_template_careerCapital_1';
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it('the first load adds them in one conditional update that only adds', async () => {
    const { prisma, store, user } = fakeDatabase(moved());
    const expected = addTemplates({ questions: own, focuses: [MINE] });

    expect(await store.load('u1')).toEqual(expected);

    expect(user).toMatchObject({ ...expected, templatesAdded: true });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(1);
    const [{ where, data }] = prisma.user.updateMany.mock.calls[0];
    expect(where).toEqual({ id: 'u1', OR: [{ templatesAdded: { isSet: false } }, { templatesAdded: null }] });
    expect(data).toEqual({
      questions: { push: expected.questions.slice(own.length) },
      focuses: { push: expected.focuses.slice(1) },
      customTitles: toCustomTitles(expected.questions),
      additionalFields: expect.arrayContaining(['customField_1', T1]),
      templatesAdded: true,
    });
  });

  it('a user whose questions are still in the old fields, and a new user, get them too', async () => {
    const old = fakeDatabase({ id: 'u1', customTitles: { whatWentWell: 'Wins', customField_1_title: 'Exercise?' }, additionalFields: ['customField_1'] });
    const expected = addTemplates({ questions: questionsFromLegacy({ whatWentWell: 'Wins', customField_1_title: 'Exercise?' }, ['customField_1']), focuses: [] });
    expect(await old.store.load('u1')).toEqual(expected);
    expect(old.user).toMatchObject({ ...expected, templatesAdded: true });

    const fresh = fakeDatabase({ id: 'u1', customTitles: null, additionalFields: null });
    expect((await fresh.store.load('u1'))?.focuses).toHaveLength(13);
    expect(fresh.user.questions).toHaveLength(5 + 56);
  });

  it('A second visit adds nothing', async () => {
    const { prisma, store, user } = fakeDatabase(moved());
    const first = await store.load('u1');
    const stored = JSON.stringify(user);
    expect(await store.load('u1')).toEqual(first);
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(user)).toBe(stored);
  });

  it('A renamed template question is not added again', async () => {
    const { store } = fakeDatabase(moved());
    const first = (await store.load('u1'))!;
    await store.save('u1', withTitle(first.questions, `${T1}_title`, 'My skill?'));
    const again = (await store.load('u1'))!;
    expect(again.questions).toEqual(withTitle(first.questions, `${T1}_title`, 'My skill?'));
    expect(again.focuses).toEqual(first.focuses);
  });

  it('A deleted template focus does not come back', async () => {
    const { store, user } = fakeDatabase(moved());
    await store.load('u1');
    user.focuses = user.focuses!.filter(focus => focus.id !== 'focus_template_careerCapital');
    const again = (await store.load('u1'))!;
    expect(again.focuses).toHaveLength(13);
    expect(again.focuses.map(focus => focus.name)).not.toContain('Career Capital');
    expect(again.questions.find(q => q.id === T1)?.focuses).toEqual([]);
  });

  it('Two tabs opened together add the focuses once', async () => {
    const { prisma, store, user } = fakeDatabase(moved());
    const [a, b] = await Promise.all([store.load('u1'), store.load('u1')]);
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(2); // both tried; the second changed nothing
    expect(a).toEqual(b);
    expect(user.focuses).toHaveLength(14);
    expect(new Set(user.questions!.map(q => q.id)).size).toBe(user.questions!.length);
    expect(user.questions).toHaveLength(own.length + 56);
  });

  it("a save that lands between the read and the write keeps the user's edit", async () => {
    const { prisma, store, user } = fakeDatabase(moved());
    const write = prisma.user.updateMany.getMockImplementation()!;
    prisma.user.updateMany.mockImplementationOnce(async args => {
      user.questions = withTitle(own, 'whatWentWell', 'Wins'); // an old tab
      return write(args);
    });
    const loaded = (await store.load('u1'))!;
    expect(user.questions!.slice(0, own.length)).toEqual(withTitle(own, 'whatWentWell', 'Wins'));
    expect(loaded.questions).toEqual(user.questions);
  });

  it('fails the load when the templates cannot be stored, and the next load adds them', async () => {
    const { prisma, store, user } = fakeDatabase(moved());
    const write = prisma.user.updateMany.getMockImplementation()!;
    prisma.user.updateMany.mockRejectedValue(new Error('connection reset'));
    // A list without templates would make the page drop the text typed in one.
    await expect(store.load('u1')).rejects.toThrow('connection reset');
    expect(user).toEqual(moved());
    prisma.user.updateMany.mockImplementation(write);
    expect((await store.load('u1'))?.focuses).toHaveLength(14);
  });

  it('a tab whose write is refused because another tab is adding them gets them too', async () => {
    const { prisma, store, user } = fakeDatabase(moved());
    const write = prisma.user.updateMany.getMockImplementation()!;
    prisma.user.updateMany.mockImplementationOnce(async () => { throw new Error('write conflict'); });
    prisma.user.updateMany.mockImplementationOnce(async args => {
      await write(args); // the other tab's write lands first
      throw new Error('write conflict');
    });
    expect(await store.load('u1')).toEqual(addTemplates({ questions: own, focuses: [MINE] }));
    expect(user.questions).toHaveLength(own.length + 56);
  });

  it.each(['finds the templates there', 'is refused'])('a save that overlaps the first load keeps the templates and the edit (its write %s)', async how => {
    const { prisma, store, user } = fakeDatabase(moved());
    const read = prisma.user.findUnique.getMockImplementation()!;
    // An old tab's save reads, then the first load runs, then the save writes.
    prisma.user.findUnique.mockImplementationOnce(async args => {
      const before = await read(args);
      await store.load('u1');
      if (how === 'is refused') prisma.user.updateMany.mockRejectedValueOnce(new Error('write conflict'));
      return before;
    });
    const edited = withTitle(own, 'whatWentWell', 'Wins');
    await store.save('u1', edited);
    expect(user).toMatchObject({ ...addTemplates({ questions: edited, focuses: [MINE] }), templatesAdded: true });
  });

  it.each(Array.from({ length: 60 }, (_, seed) => seed))('A deleted focus and its unused questions never come back (random tabs, %i)', async seed => {
    let state = seed + 1;
    const random = (n: number) => (state = (state * 48271) % 2147483647) % n;
    const pick = <T,>(list: T[]) => list[random(list.length)];
    const { prisma, store, user } = fakeDatabase(moved());
    const read = prisma.user.findUnique.getMockImplementation()!;
    const deleted = new Set<string>();
    const templateTitles = new Map(addTemplates({ questions: own, focuses: [] }).questions.filter(q => !own.some(({ id }) => id === q.id)).map(q => [q.id, q.title]));
    const tabs: { base: QuestionsAndFocuses; now: QuestionsAndFocuses }[] = [];
    const openTab = async () => {
      const loaded = (await store.load('u1'))!;
      tabs.push({ base: loaded, now: loaded });
    };
    const overlapWithALoad = () => {
      prisma.user.findUnique.mockImplementationOnce(async args => {
        const before = await read(args);
        await store.load('u1');
        return before;
      });
    };
    // A tab from before the templates.
    tabs.push({ base: { questions: own, focuses: [MINE] }, now: { questions: own, focuses: [MINE] } });
    for (let step = 0; step < 40; step += 1) {
      if (random(5) === 0) await openTab();
      const tab = pick(tabs);
      const { questions, focuses } = tab.now;
      const action = random(5);
      if (action === 0 && focuses.length > 0) {
        const { id } = pick(focuses);
        const unused = unusedTemplateQuestions(questions, id);
        tab.now = { ...withoutFocus(tab.now, id), questions: withoutFocus(tab.now, id).questions.filter(q => !unused.includes(q.id)) };
      } else if (action === 1 && focuses.length > 0) {
        const { id } = pick(focuses);
        tab.now = { questions, focuses: focuses.map(focus => (focus.id === id ? { id, name: `Name ${step}` } : focus)) };
      } else if (action === 2 && focuses.length > 0) {
        tab.now = { questions: withTicks(questions, pick(questions).id, [pick(focuses).id]), focuses };
      } else if (action === 3) {
        const question = pick(questions);
        tab.now = { questions: withTitle(questions, question.isDefault ? question.id : `${question.id}_title`, `Title ${step}`), focuses };
      }
      if (random(3) === 0) continue; // it goes with a later save
      if (random(4) === 0) overlapWithALoad();
      const changes = focusChanges(tab.base, tab.now) ?? undefined;
      const before = structuredClone(user.questions!);
      await store.save('u1', tab.now.questions, changes);
      tab.base = tab.now;
      for (const id of changes?.removedFocuses ?? []) deleted.add(id);
      const left = new Set(user.questions!.map(q => q.id));
      for (const gone of before.filter(q => !left.has(q.id))) {
        // Nobody renamed it or put it in another focus, as far as the server knew.
        expect(templateTitles.get(gone.id)).toBe(gone.title);
        expect(gone.focuses.filter(id => user.focuses!.some(focus => focus.id === id))).toEqual([]);
        deleted.add(gone.id);
      }
      expect([...user.focuses!.map(focus => focus.id), ...left].filter(id => deleted.has(id))).toEqual([]);
      expect(left.size).toBe(user.questions!.length); // no doubles
      const known = new Set(user.focuses!.map(focus => focus.id));
      expect(user.questions!.flatMap(q => q.focuses).filter(id => !known.has(id))).toEqual([]);
      for (const { id } of own) expect(left.has(id)).toBe(true);
    }
  });

  it('a save stops trying when the user changes again and again', async () => {
    const { prisma, store, user } = fakeDatabase(moved());
    prisma.user.updateMany.mockResolvedValue({ count: 0 });
    await expect(store.save('u1', withTitle(own, 'whatWentWell', 'Wins'))).rejects.toThrow('The user changes all the time');
    expect(prisma.user.updateMany).toHaveBeenCalledTimes(4);
    expect(user.questions).toEqual(own); // nothing stored
  });

  it('a save by an account without the templates yet leaves them to the next load', async () => {
    const { store, user } = fakeDatabase(moved());
    const edited = withTitle(own, 'whatWentWell', 'Wins');
    expect(await store.save('u1', edited)).toEqual({ questions: edited, focuses: [MINE] });
    expect(user.templatesAdded).toBeUndefined();
    expect(await store.load('u1')).toEqual(addTemplates({ questions: edited, focuses: [MINE] }));
  });
});
