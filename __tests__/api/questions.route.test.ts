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
    expect(await res.json()).toEqual({ questions });
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { questions: true, customTitles: true, additionalFields: true },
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

    expect(await (await GET()).json()).toEqual({ questions });
  });

  it('GET answers 404 for a user that no longer exists', async () => {
    mockFindUnique.mockResolvedValue(null);
    expect((await GET()).status).toBe(404);
  });

  it('PUT writes the questions and mirrors them to the old fields in one update for the session user', async () => {
    const res = await PUT(put({ questions, userId: 'someone-else' }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ questions });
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
    mockFindUnique.mockResolvedValue({ questions: stored });

    // The US054 build sends the focuses it loaded: none, or old ones.
    await PUT(put({ questions: withTitle(questions, 'nextStep', 'Next?') }));
    await PUT(put({ questions: questions.map(q => (q.id === 'nextStep' ? { ...q, focuses: ['focus_9'] } : q)) }));

    expect(mockFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'user-1' } }));
    expect(mockUpdate.mock.calls[0][0].data.questions.set).toEqual(withTitle(stored, 'nextStep', 'Next?'));
    expect(mockUpdate.mock.calls[1][0].data.questions.set).toEqual(stored);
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
