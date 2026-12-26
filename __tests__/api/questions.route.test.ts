/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, PUT } from '@/app/api/questions/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth/next';
import {
  DEFAULT_QUESTION_TITLES,
  questionsFromLegacy,
  withTitle,
  type Question,
} from '@/modules/reflection/domain/question';
import { addTemplates } from '@/modules/reflection/domain/templates';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ user: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() } }));

const mockFindUnique = prisma.user.findUnique as jest.Mock;
const mockUpdate = prisma.user.update as jest.Mock;
const mockUpdateMany = prisma.user.updateMany as jest.Mock;

const questions = withTitle(questionsFromLegacy({ whatWentWell: 'Wins today' }, ['customField_1']), 'customField_1_title', 'Exercise?');

function put(body: unknown) {
  return new NextRequest('http://localhost/api/questions', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('/api/questions', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1', email: 'ann@example.com' } });
    mockFindUnique.mockReset().mockResolvedValue({ templatesAdded: true });
    mockUpdate.mockReset().mockResolvedValue({ id: 'user-1' });
    mockUpdateMany.mockReset().mockResolvedValue({ count: 1 });
  });

  afterEach(() => jest.restoreAllMocks());

  it('Signed-out requests are refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    expect((await GET()).status).toBe(401);
    expect((await PUT(put({ questions }))).status).toBe(401);
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('GET derives the questions from the old fields while they are not moved, and writes nothing once the templates were added', async () => {
    mockFindUnique.mockResolvedValue({
      templatesAdded: true,
      questions: [],
      customTitles: { whatWentWell: 'Wins today', customField_1_title: 'Exercise?' },
      additionalFields: ['customField_1'],
    });

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ questions, focuses: [] });
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { focuses: true, questions: true, customTitles: true, additionalFields: true, templatesAdded: true },
    });
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockUpdateMany).not.toHaveBeenCalled();
  });

  it('GET gives the default questions to a user who never saved any', async () => {
    mockFindUnique.mockResolvedValue({ questions: [], customTitles: null, additionalFields: null, templatesAdded: true });

    const body = await (await GET()).json();

    expect(body.questions.map((q: Question) => q.title)).toEqual(Object.values(DEFAULT_QUESTION_TITLES));
  });

  it('GET returns moved questions in order, not the old fields', async () => {
    mockFindUnique.mockResolvedValue({
      templatesAdded: true,
      questions: [...questions].reverse(),
      customTitles: { whatWentWell: 'Stale title' },
      additionalFields: [],
    });

    expect(await (await GET()).json()).toEqual({ questions, focuses: [] });
  });

  it('GET adds the templates for the session user on the first visit, in the same reply shape', async () => {
    const added = addTemplates({ questions, focuses: [] });
    mockFindUnique.mockResolvedValueOnce({ questions, focuses: [] }).mockResolvedValue({ ...added, templatesAdded: true });
    const body = await (await GET()).json();
    expect(Object.keys(body)).toEqual(['questions', 'focuses']);
    expect(body.focuses).toHaveLength(13);
    expect(body.questions.slice(0, questions.length)).toEqual(questions);
    expect(mockUpdateMany).toHaveBeenCalledTimes(1);
    expect(mockUpdateMany.mock.calls[0][0].where.id).toBe('user-1');
  });

  it('GET answers 500 without details when the templates cannot be stored', async () => {
    mockFindUnique.mockResolvedValue({ questions, focuses: [] });
    mockUpdateMany.mockRejectedValue(new Error('secret host'));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
    expect(console.error).toHaveBeenCalled();
  });

  it('GET answers 404 for a user that no longer exists', async () => {
    mockFindUnique.mockResolvedValue(null);
    expect((await GET()).status).toBe(404);
  });

  it('PUT writes the questions and mirrors them to the old fields in one update for the session user', async () => {
    const res = await PUT(put({ questions, userId: 'someone-else' }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ questions, focuses: [] });
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        questions: { set: questions },
        customTitles: { ...DEFAULT_QUESTION_TITLES, whatWentWell: 'Wins today', customField_1_title: 'Exercise?' },
        additionalFields: ['customField_1'],
      },
      select: { id: true },
    });
  });

  it('Nothing is saved to the wrong account after a switch in another tab', async () => {
    // Loaded for user-2, but user-1 is signed in by now. A user without the templates has the save that retries.
    for (const templatesAdded of [true, null]) {
      mockFindUnique.mockClear().mockResolvedValue({ questions, focuses: [], templatesAdded });
      const res = await PUT(put({ questions: withTitle(questions, 'nextStep', 'Next?'), expectedUserId: 'user-2' }));
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'Another account is signed in', code: 'wrong-account' });
      for (const call of [mockFindUnique, mockUpdate, mockUpdateMany]) expect(call).not.toHaveBeenCalled();
    }
  });

  it('PUT saves for the account the questions were loaded for, and for a tab that does not say which', async () => {
    for (const body of [{ questions, expectedUserId: 'user-1' }, { questions }]) {
      expect((await PUT(put(body))).status).toBe(200);
      expect(mockUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'user-1' } }));
    }
    expect(mockUpdate).toHaveBeenCalledTimes(2);
  });

  it('PUT stores only the Question fields', async () => {
    const extra = questions.map(q => ({ ...q, secret: 'x' }));

    await PUT(put({ questions: extra }));

    expect(mockUpdate.mock.calls[0][0].data.questions.set).toEqual(questions);
  });

  it('An old tab saving questions keeps their focuses', async () => {
    const stored = questions.map(q => (q.id === 'whatWentWell' || q.id === 'customField_1' ? { ...q, focuses: ['focus_1'] } : q));
    mockFindUnique.mockResolvedValue({ questions: stored, focuses: [{ id: 'focus_1', name: 'Career Capital' }], templatesAdded: true });

    // The US054 build sends the focuses it loaded: none, or old ones.
    await PUT(put({ questions: withTitle(questions, 'nextStep', 'Next?') }));
    await PUT(put({ questions: questions.map(q => (q.id === 'nextStep' ? { ...q, focuses: ['focus_9'] } : q)) }));

    expect(mockFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'user-1' } }));
    expect(mockUpdate.mock.calls[0][0].data.questions.set).toEqual(withTitle(stored, 'nextStep', 'Next?'));
    expect(mockUpdate.mock.calls[1][0].data.questions.set).toEqual(stored);
  });

  describe('template questions', () => {
    const T1 = 'customField_template_careerCapital_1';
    const T2 = 'customField_template_careerCapital_2';
    const TEMPLATE_FOCUS = { id: 'focus_template_careerCapital', name: 'Career Capital' };
    const withTemplates = [
      ...questions,
      ...[T1, T2].map((id, i) => ({ id, title: `Template ${i + 1}`, isDefault: false, order: questions.length + i, focuses: [TEMPLATE_FOCUS.id] })),
    ];
    const saved = () => mockUpdate.mock.calls.at(-1)![0].data;
    beforeEach(() => mockFindUnique.mockResolvedValue({ questions: withTemplates, focuses: [TEMPLATE_FOCUS], templatesAdded: true }));

    it('An old tab saving questions keeps the ready-made focuses', async () => {
      // Its list is from before the templates; the user renames one question and adds another.
      const added = { id: 'customField_2', title: 'Reading?', isDefault: false, order: 6, focuses: [] };
      const res = await PUT(put({ questions: [...withTitle(questions, 'nextStep', 'Next?'), added] }));

      const set: Question[] = saved().questions.set;
      expect(set.slice(0, 7)).toEqual([...withTitle(questions, 'nextStep', 'Next?'), added]);
      // At the end, in their order, with their ticks.
      expect(set.slice(7).map(({ id, title, focuses }) => ({ id, title, focuses }))).toEqual(
        withTemplates.slice(6).map(({ id, title, focuses }) => ({ id, title, focuses }))
      );
      expect(new Set(set.map(q => q.order)).size).toBe(set.length);
      expect(saved()).not.toHaveProperty('focuses');
      expect(saved().additionalFields).toEqual(['customField_1', 'customField_2', T1, T2]);
      expect((await res.json()).focuses).toEqual([TEMPLATE_FOCUS]);
    });

    it('A removed template question does not come back', async () => {
      const without = withTemplates.filter(q => q.id !== T1);
      await PUT(put({ questions: without, focusChanges: { put: [], ticks: {}, removedQuestions: [T1] } }));
      expect(saved().questions.set).toEqual(without);

      // Another new tab still shows it and saves its whole list.
      mockFindUnique.mockResolvedValue({ questions: without, focuses: [TEMPLATE_FOCUS], templatesAdded: true });
      await PUT(put({ questions: withTitle(withTemplates, 'nextStep', 'Next?') }));
      expect(saved().questions.set).toEqual(withTitle(without, 'nextStep', 'Next?'));
    });

    it('a template question can only be removed on purpose, and nothing else by that list', async () => {
      const without = withTemplates.filter(q => q.id !== T1);
      await PUT(put({ questions: without }));
      expect(saved().questions.set.map((q: Question) => q.id)).toContain(T1);
      // An Own Question is removed by leaving it out, as before; naming it does nothing.
      await PUT(put({ questions: withTemplates, focusChanges: { put: [], ticks: {}, removedQuestions: ['customField_1', T2] } }));
      expect(saved().questions.set).toEqual(withTemplates);
      await PUT(put({ questions: withTemplates.filter(q => q.id !== 'customField_1') }));
      expect(saved().questions.set.map((q: Question) => q.id)).not.toContain('customField_1');
    });

    it('PUT drops the unused questions of a deleted focus, but not one that changed elsewhere', async () => {
      const focusChanges = {
        put: [], ticks: {}, removedFocuses: [TEMPLATE_FOCUS.id], unusedQuestions: [{ id: T1, title: 'Template 1' }, { id: T2, title: 'Older text' }],
      };
      await PUT(put({ questions, focusChanges }));
      expect(saved().focuses).toEqual({ set: [] });
      expect(saved().questions.set.map((q: Question) => q.id)).toEqual([...questions.map(q => q.id), T2]);
    });

    it.each([
      ['not a list', 'x'],
      ['without a title', [{ id: T1 }]],
      ['an id with other characters', [{ id: 'a b', title: 'x' }]],
    ])('PUT refuses unused questions that are %s', async (_case, unusedQuestions) => {
      expect((await PUT(put({ questions, focusChanges: { put: [], ticks: {}, unusedQuestions } }))).status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it.each([
      ['not a list', T1],
      ['an id with other characters', ['a b']],
      ['more than 500', Array.from({ length: 501 }, (_, i) => `customField_template_${i}`)],
    ])('PUT refuses removed questions that are %s', async (_case, removedQuestions) => {
      expect((await PUT(put({ questions, focusChanges: { put: [], ticks: {}, removedQuestions } }))).status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  const CAREER = { id: 'focus_1', name: 'Career Capital' };
  const JOB = { id: 'focus_2', name: 'Job search' };
  const ticked = (id: string, focuses: string[]) => questions.map(q => (q.id === id ? { ...q, focuses } : q));

  it('GET returns the focuses, and drops ticks of a focus that does not exist', async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('nextStep', ['focus_gone', 'focus_1']), focuses: [CAREER], templatesAdded: true });

    expect(await (await GET()).json()).toEqual({ questions: ticked('nextStep', ['focus_1']), focuses: [CAREER] });
  });

  it('PUT stores a new focus and its ticks with the questions in one update', async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('whatWentWell', ['focus_1']), focuses: [CAREER], templatesAdded: true });

    const res = await PUT(put({ questions, focusChanges: { put: [{ ...JOB, name: ' Job search ' }], ticks: { nextStep: ['focus_2'] } } }));

    const set = questions.map(q => ({ ...q, focuses: q.id === 'whatWentWell' ? ['focus_1'] : q.id === 'nextStep' ? ['focus_2'] : [] }));
    expect(await res.json()).toEqual({ questions: set, focuses: [CAREER, JOB] });
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate.mock.calls[0][0].data).toMatchObject({ questions: { set }, focuses: { set: [CAREER, JOB] } });
  });

  it('A deliberate untick is saved', async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('whatWentWell', ['focus_1']), focuses: [CAREER], templatesAdded: true });

    await PUT(put({ questions, focusChanges: { put: [], ticks: { whatWentWell: [] } } }));

    const { data } = mockUpdate.mock.calls[0][0];
    expect(data.questions.set).toEqual(questions);
    expect(data).not.toHaveProperty('focuses');
  });

  it('PUT accepts a focus called No focus, which an old tab can still create', async () => {
    mockFindUnique.mockResolvedValue({ questions, focuses: [CAREER], templatesAdded: true });
    const focus = { id: 'focus_2', name: 'No focus' };

    const res = await PUT(put({ questions, focusChanges: { put: [focus], ticks: { nextStep: ['focus_2'] } } }));

    expect(res.status).toBe(200);
    expect((await res.json()).focuses).toEqual([CAREER, focus]);
  });

  it('PUT renames and deletes focuses, and stores an empty list after the last one', async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('whatWentWell', ['focus_1']), focuses: [CAREER, JOB], templatesAdded: true });
    const renamedFocuses = [{ id: 'focus_2', name: ' New job ' }, { id: 'focus_gone', name: 'Gone' }];
    const res = await PUT(put({ questions, focusChanges: { put: [], ticks: {}, renamedFocuses, removedFocuses: ['focus_1'] } }));
    expect(await res.json()).toEqual({ questions, focuses: [{ id: 'focus_2', name: 'New job' }] });
    expect(mockUpdate.mock.calls[0][0].data).toMatchObject({ questions: { set: questions }, focuses: { set: [{ id: 'focus_2', name: 'New job' }] } });

    mockFindUnique.mockResolvedValue({ questions, focuses: [JOB], templatesAdded: true });
    await PUT(put({ questions, focusChanges: { put: [], ticks: {}, removedFocuses: ['focus_2'] } }));
    expect(mockUpdate.mock.calls[1][0].data.focuses).toEqual({ set: [] });

    // Another tab still shows it.
    mockFindUnique.mockResolvedValue({ questions, focuses: [], templatesAdded: true });
    await PUT(put({ questions: ticked('nextStep', ['focus_2']), focusChanges: { put: [], ticks: { nextStep: ['focus_2'] }, renamedFocuses: [JOB] } }));
    expect(mockUpdate.mock.calls[2][0].data).toMatchObject({ questions: { set: questions }, focuses: { set: [] } });
  });

  it("A stale new tab's title edit keeps another device's focus", async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('whatWentWell', ['focus_2']), focuses: [CAREER, JOB], templatesAdded: true });

    await PUT(put({ questions: withTitle(questions, 'nextStep', 'Next?') }));

    const { data } = mockUpdate.mock.calls[0][0];
    expect(data.questions.set).toEqual(withTitle(ticked('whatWentWell', ['focus_2']), 'nextStep', 'Next?'));
    expect(data).not.toHaveProperty('focuses');
  });

  it.each<[string, unknown]>([
    ['a name over 30 characters', { put: [{ id: 'focus_1', name: 'x'.repeat(31) }], ticks: {} }],
    ['the name All', { put: [{ id: 'focus_1', name: 'all' }], ticks: {} }],
    ['a focus id with other characters', { put: [{ id: 'focus 1', name: 'Career Capital' }], ticks: {} }],
    ['ticks that are not a list', { put: [], ticks: { nextStep: 'focus_1' } }],
    ['a new name over 30 characters', { put: [], ticks: {}, renamedFocuses: [{ id: 'focus_1', name: 'x'.repeat(31) }] }],
    ['the new name All', { put: [], ticks: {}, renamedFocuses: [{ id: 'focus_1', name: 'all' }] }],
    ['a renamed id with other characters', { put: [], ticks: {}, renamedFocuses: [{ id: 'focus 1', name: 'Career' }] }],
    ['a deleted id with other characters', { put: [], ticks: {}, removedFocuses: ['focus 1'] }],
    ['more than 100 deleted focuses', { put: [], ticks: {}, removedFocuses: Array.from({ length: 101 }, (_, i) => `focus_${i}`) }],
    ['more than 100 focuses', { put: Array.from({ length: 101 }, (_, i) => ({ id: `focus_${i}`, name: `Focus ${i}` })), ticks: {} }],
  ])('PUT refuses focus changes with %s', async (_case, focusChanges) => {
    expect((await PUT(put({ questions, focusChanges }))).status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  const own = (fields: Partial<Question>): Question => ({
    id: 'customField_2', title: 'Reading?', isDefault: false, order: 7, focuses: [], ...fields,
  });

  it.each<[string, unknown]>([
    ['malformed JSON', '{'],
    ['an expected account that is no text', { questions, expectedUserId: 1 }],
    ['no list', {}],
    ['a Default Question missing', { questions: questions.slice(1) }],
    ['a Default Question twice', { questions: [...questions, questions[0]] }],
    ['an Own Question flagged as default', { questions: [...questions, own({ isDefault: true })] }],
    ['a Default Question flagged as own', { questions: [{ ...questions[0], isDefault: false }, ...questions.slice(1)] }],
    ['an id with other characters', { questions: [...questions, own({ id: 'customField_2; drop' })] }],
    ['a title over 20,000 characters', { questions: [...questions, own({ title: 'x'.repeat(20_001) })] }],
    ['more than 500 questions', {
      questions: [...questions, ...Array.from({ length: 500 }, (_, i) => own({ id: `customField_x${i}`, order: 7 + i }))],
    }],
  ])('PUT refuses %s', async (_case, body) => {
    const res = await PUT(put(body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid questions' });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('accepts a title of exactly 20,000 characters', async () => {
    const res = await PUT(put({ questions: [...questions, own({ title: 'x'.repeat(20_000) })] }));
    expect(res.status).toBe(200);
  });

  it('A database error returns a generic message', async () => {
    mockUpdate.mockRejectedValue(new Error('connection reset by peer at 10.0.0.5'));
    mockFindUnique.mockRejectedValue(new Error('connection reset by peer at 10.0.0.5'));

    const putRes = await PUT(put({ questions }));
    const getRes = await GET();

    expect(putRes.status).toBe(500);
    expect(await putRes.json()).toEqual({ error: 'Internal server error' });
    expect(getRes.status).toBe(500);
    expect(await getRes.json()).toEqual({ error: 'Internal server error' });
  });
});
