/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/journal/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth';
import { toServer } from '@/modules/reflection/adapters/httpJournalRepository';
import { DEFAULT_QUESTION_TITLES, emptyAnswers, entryTitles } from '@/modules/reflection/domain/entry';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ journalEntry: { create: jest.fn(), findMany: jest.fn() } }));

const mockCreate = prisma.journalEntry.create as jest.Mock;
const mockFindMany = prisma.journalEntry.findMany as jest.Mock;
let ip = 0;

function post(body: unknown) {
  ip += 1;
  return new NextRequest('http://localhost/api/journal', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.1.0.${ip}` },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/journal', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
    mockCreate.mockReset().mockImplementation(({ data }) => Promise.resolve({ id: 'e1', createdAt: new Date(), ...data }));
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['an equals sign', 'reason = I was tired, confidence = high'],
    ['the word javascript:', 'Learned javascript: closures are neat'],
    ['an HTML tag', 'Explained the <script> tag to a junior dev'],
  ])('saves ordinary writing that contains %s', async (_case, text) => {
    const res = await POST(post({ whatWentWell: text, timestamp: 1, customTitles: {} }));

    expect(res.status).toBe(201);
    expect(mockCreate).toHaveBeenCalledWith({ data: expect.objectContaining({ whatWentWell: text, userId: 'user-1' }) });
  });

  it('stores custom question answers and titles', async () => {
    await POST(post({ whatWentWell: '', customField_1: 'Ran 5k', customField_1_title: 'Exercise?' }));

    const { data } = mockCreate.mock.calls[0][0];
    expect(data.dynamicFields).toEqual({ customField_1: 'Ran 5k' });
    expect(data.customTitles).toEqual({ customField_1_title: 'Exercise?' });
  });

  it('rejects a body that is not a journal entry', async () => {
    const res = await POST(post({ whatWentWell: { nested: 'object' } }));
    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('rejects malformed JSON', async () => {
    const res = await POST(post('{not json'));
    expect(res.status).toBe(400);
  });

  it('rejects a signed-out request', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);
    const res = await POST(post({ whatWentWell: 'x' }));
    expect(res.status).toBe(401);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('returns a clean 500 when the database fails', async () => {
    mockCreate.mockRejectedValue(new Error('connection reset by peer at 10.0.0.5'));
    const res = await POST(post({ whatWentWell: 'x' }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Could not save the entry' });
  });

  it('accepts exactly what the app sends for a full entry', async () => {
    const answers = {
      ...emptyAnswers(),
      whatWentWell: 'Shipped it',
      timeJournaling: '9:00am - 10:00am focus',
      customField_1733300000000_k3j9x2abc: 'Ran 5k',
      customField_1733300000000_k3j9x2abc_title: 'Exercise?',
    };
    const payload = toServer({
      ...answers,
      userGoal: 'Find a job',
      timestamp: 1733300000000,
      customTitles: entryTitles(answers, DEFAULT_QUESTION_TITLES, ['customField_1733300000000_k3j9x2abc']),
    });

    const res = await POST(post(payload));

    expect(res.status).toBe(201);
    const { data } = mockCreate.mock.calls[0][0];
    expect(data.dynamicFields).toEqual({ customField_1733300000000_k3j9x2abc: 'Ran 5k' });
    expect(data.timeJournaling).toBe('9:00am - 10:00am focus');
  });
});

function get() {
  ip += 1;
  return new NextRequest('http://localhost/api/journal', { headers: { 'x-forwarded-for': `10.1.0.${ip}` } });
}

describe('GET /api/journal', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1', email: 'ann@example.com' } });
    mockFindMany.mockReset();
  });

  afterEach(() => jest.restoreAllMocks());

  it('Users only see and change their own data (GET: newest first, for the session user id)', async () => {
    const entries = [
      { id: 'e2', userId: 'user-1', whatWentWell: 'Newer', createdAt: '2026-12-07T10:00:00.000Z' },
      { id: 'e1', userId: 'user-1', whatWentWell: 'Older', createdAt: '2026-12-06T10:00:00.000Z' },
    ];
    mockFindMany.mockResolvedValue(entries);

    const res = await GET(get());

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(entries);
    expect(mockFindMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, orderBy: { createdAt: 'desc' } });
  });

  it('Signed-out calls to user data are refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await GET(get());

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('Security headers are sent', async () => {
    mockFindMany.mockResolvedValue([]);

    const res = await GET(get());

    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Content-Security-Policy')).toContain("default-src 'self'");
  });
});
