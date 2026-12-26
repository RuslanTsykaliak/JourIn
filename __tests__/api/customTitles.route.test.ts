/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/custom-titles/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth/next';
import { questionsFromLegacy } from '@/modules/reflection/domain/question';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ user: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() } }));

const mockFindUnique = prisma.user.findUnique as jest.Mock;
const mockUpdate = prisma.user.update as jest.Mock;
const mockUpdateMany = prisma.user.updateMany as jest.Mock;

function post(body: unknown) {
  return new NextRequest('http://localhost/api/custom-titles', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('/api/custom-titles', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1', email: 'ann@example.com' } });
    mockFindUnique.mockReset().mockResolvedValue({ templatesAdded: true });
    mockUpdateMany.mockReset().mockResolvedValue({ count: 1 });
    mockUpdate.mockReset().mockImplementation(({ data }) => Promise.resolve({ id: 'user-1', ...data }));
  });

  afterEach(() => jest.restoreAllMocks());

  it('GET returns the user\'s questions', async () => {
    mockFindUnique.mockResolvedValue({
      customTitles: { whatWentWell: 'Wins today' },
      additionalFields: ['customField_1'],
    });

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      customTitles: { whatWentWell: 'Wins today' },
      additionalFields: ['customField_1'],
    });
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { customTitles: true, additionalFields: true },
    });
  });

  it('GET returns the user\'s questions (null titles and no extra questions when never saved)', async () => {
    mockFindUnique.mockResolvedValue({ customTitles: null, additionalFields: null });

    const res = await GET();

    expect(await res.json()).toEqual({ customTitles: null, additionalFields: [] });
  });

  it('POST saves titles and the question list', async () => {
    const customTitles = { whatWentWell: 'Wins today', customField_1_title: 'Exercise?' };

    const res = await POST(post({ customTitles, additionalFields: ['customField_1'] }));

    expect(res.status).toBe(200);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { customTitles, additionalFields: ['customField_1'], questions: { set: expect.any(Array) } },
      select: { id: true },
    });
    expect(await res.json()).toEqual({
      message: 'Custom titles saved successfully',
      customTitles,
      additionalFields: ['customField_1'],
    });
  });

  it.each([
    ['missing', { additionalFields: ['customField_1'] }],
    ['not an object', { customTitles: 'Wins today' }],
  ])('Missing titles are refused (%s)', async (_case, body) => {
    const res = await POST(post(body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid custom titles data' });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('Signed-out requests are refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const getRes = await GET();
    const postRes = await POST(post({ customTitles: { whatWentWell: 'x' } }));

    expect(getRes.status).toBe(401);
    expect(postRes.status).toBe(401);
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  // US054: tabs opened before the deploy post here; their edits must reach the new questions list too.
  it('POST also writes questions', async () => {
    const customTitles = { whatWentWell: 'Wins today', customField_1_title: 'Exercise?', theme: 'stray' };

    await POST(post({ customTitles, additionalFields: ['customField_1'] }));

    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate.mock.calls[0][0].data.questions).toEqual({
      set: questionsFromLegacy(customTitles, ['customField_1']),
    });
    expect(mockUpdate.mock.calls[0][0].data.questions.set.map((q: { title: string }) => q.title)).toEqual([
      'Wins today', 'What did I learn today?', 'What would I do differently?', 'What’s my next step?', 'Time Journaling', 'Exercise?',
    ]);
  });

  it.each([
    ['moved', { questions: questionsFromLegacy({}, ['customField_1']), additionalFields: [], templatesAdded: true }],
    ['not moved', { questions: [], additionalFields: ['customField_1'], templatesAdded: true }],
  ])('POST without a question list keeps the stored Own Questions (%s)', async (_case, stored) => {
    mockFindUnique.mockResolvedValue(stored);

    await POST(post({ customTitles: { customField_1_title: 'Exercise?' } }));

    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { questions: true, additionalFields: true, templatesAdded: true },
    });
    const { data } = mockUpdate.mock.calls[0][0];
    expect(data).not.toHaveProperty('additionalFields');
    expect(data.questions.set.at(-1)).toMatchObject({ id: 'customField_1', title: 'Exercise?' });
  });

  it('An old tab saving questions keeps their focuses', async () => {
    const stored = questionsFromLegacy({ customField_1_title: 'Exercise?' }, ['customField_1']).map(q =>
      q.id === 'whatWentWell' ? { ...q, focuses: ['focus_1', 'focus_2'] } : q.id === 'customField_1' ? { ...q, focuses: ['focus_2'] } : q
    );
    mockFindUnique.mockResolvedValue({ questions: stored, additionalFields: ['customField_1'], templatesAdded: true });
    const customTitles = { whatWentWell: 'Wins today', customField_1_title: 'Exercise?', customField_2_title: 'New one' };

    // With and without a question list in the request.
    await POST(post({ customTitles, additionalFields: ['customField_1', 'customField_2'] }));
    await POST(post({ customTitles }));

    const saved = (call: number) =>
      Object.fromEntries(mockUpdate.mock.calls[call][0].data.questions.set.map((q: { id: string; focuses: string[] }) => [q.id, q.focuses]));
    expect(saved(0)).toEqual({
      whatWentWell: ['focus_1', 'focus_2'], whatILearned: [], whatWouldDoDifferently: [], nextStep: [], timeJournaling: [],
      customField_1: ['focus_2'], customField_2: [],
    });
    expect(saved(1)).toMatchObject({ whatWentWell: ['focus_1', 'focus_2'], customField_1: ['focus_2'] });
    expect(mockUpdate.mock.calls[0][0].data.questions.set[0].title).toBe('Wins today');
  });

  it('An old tab saving questions keeps the ready-made focuses', async () => {
    const template = {
      id: 'customField_template_careerCapital_1', title: 'What skill did I practise today?', isDefault: false, order: 6,
      focuses: ['focus_template_careerCapital'],
    };
    const own = questionsFromLegacy({ customField_1_title: 'Exercise?' }, ['customField_1']);
    mockFindUnique.mockResolvedValue({ questions: [...own, template], additionalFields: ['customField_1'], templatesAdded: true });

    // With and without a question list in the request; neither knows the template question.
    await POST(post({ customTitles: { whatWentWell: 'Wins', customField_1_title: 'Exercise?' }, additionalFields: ['customField_1'] }));
    await POST(post({ customTitles: { whatWentWell: 'Wins', customField_1_title: 'Exercise?' } }));

    for (const [{ data }] of mockUpdate.mock.calls) {
      expect(data.questions.set).toEqual([{ ...own[0], title: 'Wins' }, ...own.slice(1), template]);
    }
  });

  it('keeps templates that are added while it saves', async () => {
    const template = { id: 'customField_template_careerCapital_1', title: 'Skill?', isDefault: false, order: 5, focuses: ['focus_template_careerCapital'] };
    const own = questionsFromLegacy(null, null);
    mockFindUnique
      .mockResolvedValueOnce({ questions: own, additionalFields: [] })
      .mockResolvedValueOnce({ questions: [...own, template], additionalFields: [], templatesAdded: true });
    mockUpdateMany.mockResolvedValue({ count: 0 }); // they are there by now
    expect((await POST(post({ customTitles: { whatWentWell: 'Wins' }, additionalFields: [] }))).status).toBe(200);
    expect(mockUpdateMany.mock.calls[0][0].where).toEqual({ id: 'user-1', OR: [{ templatesAdded: { isSet: false } }, { templatesAdded: null }] });
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate.mock.calls[0][0].data.questions.set.at(-1)).toEqual(template);
  });

  it('answers the same for an account without the templates yet', async () => {
    mockFindUnique.mockResolvedValue({ questions: [], additionalFields: ['customField_1'] });
    const res = await POST(post({ customTitles: { customField_1_title: 'Exercise?' } }));
    expect(await res.json()).toMatchObject({ customTitles: { customField_1_title: 'Exercise?' }, additionalFields: ['customField_1'] });
    expect(mockUpdateMany.mock.calls[0][0].data.questions.set.at(-1)).toMatchObject({ id: 'customField_1' });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('A database error returns a generic message', async () => {
    mockUpdate.mockRejectedValue(new Error('connection reset by peer at 10.0.0.5'));

    const res = await POST(post({ customTitles: { whatWentWell: 'x' }, additionalFields: [] }));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});
