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

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ user: { findUnique: jest.fn(), update: jest.fn() } }));

const mockFindUnique = prisma.user.findUnique as jest.Mock;
const mockUpdate = prisma.user.update as jest.Mock;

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
    mockFindUnique.mockReset();
    mockUpdate.mockReset().mockResolvedValue({ id: 'user-1' });
  });

  afterEach(() => jest.restoreAllMocks());

  it('Signed-out requests are refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    expect((await GET()).status).toBe(401);
    expect((await PUT(put({ questions }))).status).toBe(401);
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('GET derives the questions from the old fields while they are not moved, and writes nothing', async () => {
    mockFindUnique.mockResolvedValue({
      questions: [],
      customTitles: { whatWentWell: 'Wins today', customField_1_title: 'Exercise?' },
      additionalFields: ['customField_1'],
    });

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ questions, focuses: [] });
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { focuses: true, questions: true, customTitles: true, additionalFields: true },
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('GET gives the default questions to a user who never saved any', async () => {
    mockFindUnique.mockResolvedValue({ questions: [], customTitles: null, additionalFields: null });

    const body = await (await GET()).json();

    expect(body.questions.map((q: Question) => q.title)).toEqual(Object.values(DEFAULT_QUESTION_TITLES));
  });

  it('GET returns moved questions in order, not the old fields', async () => {
    mockFindUnique.mockResolvedValue({
      questions: [...questions].reverse(),
      customTitles: { whatWentWell: 'Stale title' },
      additionalFields: [],
    });

    expect(await (await GET()).json()).toEqual({ questions, focuses: [] });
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

  it('PUT stores only the Question fields', async () => {
    const extra = questions.map(q => ({ ...q, secret: 'x' }));

    await PUT(put({ questions: extra }));

    expect(mockUpdate.mock.calls[0][0].data.questions.set).toEqual(questions);
  });

  it('An old tab saving questions keeps their focuses', async () => {
    const stored = questions.map(q => (q.id === 'whatWentWell' || q.id === 'customField_1' ? { ...q, focuses: ['focus_1'] } : q));
    mockFindUnique.mockResolvedValue({ questions: stored, focuses: [{ id: 'focus_1', name: 'Career Capital' }] });

    // The US054 build sends the focuses it loaded: none, or old ones.
    await PUT(put({ questions: withTitle(questions, 'nextStep', 'Next?') }));
    await PUT(put({ questions: questions.map(q => (q.id === 'nextStep' ? { ...q, focuses: ['focus_9'] } : q)) }));

    expect(mockFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'user-1' } }));
    expect(mockUpdate.mock.calls[0][0].data.questions.set).toEqual(withTitle(stored, 'nextStep', 'Next?'));
    expect(mockUpdate.mock.calls[1][0].data.questions.set).toEqual(stored);
  });

  const CAREER = { id: 'focus_1', name: 'Career Capital' };
  const JOB = { id: 'focus_2', name: 'Job search' };
  const ticked = (id: string, focuses: string[]) => questions.map(q => (q.id === id ? { ...q, focuses } : q));

  it('GET returns the focuses, and drops ticks of a focus that does not exist', async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('nextStep', ['focus_gone', 'focus_1']), focuses: [CAREER] });

    expect(await (await GET()).json()).toEqual({ questions: ticked('nextStep', ['focus_1']), focuses: [CAREER] });
  });

  it('PUT stores a new focus and its ticks with the questions in one update', async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('whatWentWell', ['focus_1']), focuses: [CAREER] });

    const res = await PUT(put({ questions, focusChanges: { put: [{ ...JOB, name: ' Job search ' }], ticks: { nextStep: ['focus_2'] } } }));

    const set = questions.map(q => ({ ...q, focuses: q.id === 'whatWentWell' ? ['focus_1'] : q.id === 'nextStep' ? ['focus_2'] : [] }));
    expect(await res.json()).toEqual({ questions: set, focuses: [CAREER, JOB] });
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate.mock.calls[0][0].data).toMatchObject({ questions: { set }, focuses: { set: [CAREER, JOB] } });
  });

  it('A deliberate untick is saved', async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('whatWentWell', ['focus_1']), focuses: [CAREER] });

    await PUT(put({ questions, focusChanges: { put: [], ticks: { whatWentWell: [] } } }));

    const { data } = mockUpdate.mock.calls[0][0];
    expect(data.questions.set).toEqual(questions);
    expect(data).not.toHaveProperty('focuses');
  });

  it('PUT accepts a focus called No focus, which an old tab can still create', async () => {
    mockFindUnique.mockResolvedValue({ questions, focuses: [CAREER] });
    const focus = { id: 'focus_2', name: 'No focus' };

    const res = await PUT(put({ questions, focusChanges: { put: [focus], ticks: { nextStep: ['focus_2'] } } }));

    expect(res.status).toBe(200);
    expect((await res.json()).focuses).toEqual([CAREER, focus]);
  });

  it("A stale new tab's title edit keeps another device's focus", async () => {
    mockFindUnique.mockResolvedValue({ questions: ticked('whatWentWell', ['focus_2']), focuses: [CAREER, JOB] });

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
