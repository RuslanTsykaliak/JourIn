/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/journal/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth';
import { toServer } from '@/modules/reflection/adapters/httpJournalRepository';
import { DEFAULT_QUESTION_TITLES, MAX_ANSWER_LENGTH, emptyAnswers, entryTitles } from '@/modules/reflection/domain/entry';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ journalEntry: { create: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() } }));

const mockCreate = prisma.journalEntry.create as jest.Mock;
const mockFindMany = prisma.journalEntry.findMany as jest.Mock;
const mockFindFirst = prisma.journalEntry.findFirst as jest.Mock;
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

  it('accepts an answer at the shared limit and refuses a longer one', async () => {
    expect((await POST(post({ whatWentWell: 'x'.repeat(MAX_ANSWER_LENGTH) }))).status).toBe(201);
    expect((await POST(post({ whatWentWell: 'x'.repeat(MAX_ANSWER_LENGTH + 1) }))).status).toBe(400);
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

  it('stores a template answer like any extra question', async () => {
    const id = 'customField_template_careerCapital_1';
    const titles = { [`${id}_title`]: 'What skill did I practise today?' };
    const res = await POST(post({ [id]: 'Closures', ...titles, timestamp: 1, customTitles: titles, focus: 'Career Capital' }));

    expect(res.status).toBe(201);
    const { data } = mockCreate.mock.calls[0][0];
    expect(data.dynamicFields).toEqual({ [id]: 'Closures' });
    expect(data.customTitles).toEqual(titles);
  });

  it('The entry records the focus name', async () => {
    const res = await POST(post({ whatWentWell: 'Shipped it', timestamp: 1, customTitles: {}, focus: ' Career Capital ' }));

    expect(res.status).toBe(201);
    expect(mockCreate.mock.calls[0][0].data).toMatchObject({ focus: 'Career Capital', dynamicFields: {}, customTitles: {} });
  });

  it('A focus already called No focus keeps working', async () => {
    const res = await POST(post({ whatWentWell: 'Shipped it', timestamp: 1, customTitles: {}, focus: 'No focus' }));

    expect(res.status).toBe(201);
    expect(mockCreate.mock.calls[0][0].data).toMatchObject({ focus: 'No focus' });
  });

  it.each([
    ['empty', ''],
    ['too long', 'x'.repeat(31)],
    ['longer than an answer', 'x'.repeat(MAX_ANSWER_LENGTH + 1)],
    ['All', 'All'],
    ['All with dots', 'A.l.l'],
    ['only dots', '...'],
    ['a number', 7],
    ['null', null],
    ['an object', { name: 'Career Capital' }],
  ])('a bad focus still saves the entry (%s)', async (_case, focus) => {
    const res = await POST(post({ whatWentWell: 'Shipped it', timestamp: 1, customTitles: {}, focus }));

    expect(res.status).toBe(201);
    expect(mockCreate.mock.calls[0][0].data).toMatchObject({ whatWentWell: 'Shipped it' });
    expect(mockCreate.mock.calls[0][0].data).not.toHaveProperty('focus');
  });

  it('An entry written in All has no focus', async () => {
    // Like Prisma: an optional field that is not written reads back as null.
    mockCreate.mockImplementation(({ data }) => Promise.resolve({ id: 'e1', createdAt: new Date(), focus: null, ...data }));

    const res = await POST(post({ whatWentWell: 'Shipped it', timestamp: 1, customTitles: {} }));

    expect(res.status).toBe(201);
    expect(mockCreate.mock.calls[0][0].data).not.toHaveProperty('focus');
    expect((await res.json()).focus).toBeNull();
  });
});

describe('POST /api/journal with the id and written time of the entry (US047)', () => {
  const ID = '6750a1b2c3d4e5f601234567';
  const NOW = new Date('2026-12-16T21:20:00.000Z');
  const WRITTEN = Date.parse('2026-12-16T21:00:00.000Z');
  type Row = { id: string; userId: string; createdAt: Date; whatWentWell?: string };
  let rows: Row[];

  const body = (extra: object = {}) => ({
    id: ID,
    timestamp: WRITTEN,
    expectedUserId: 'user-1',
    whatWentWell: 'Shipped it',
    customTitles: {},
    ...extra,
  });
  const signInAs = (id: string) => (getServerSession as jest.Mock).mockResolvedValue({ user: { id } });

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask', 'setTimeout'] });
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    signInAs('user-1');
    rows = [];
    // Like MongoDB: the unique _id decides, also between simultaneous requests.
    mockCreate.mockReset().mockImplementation(async ({ data }) => {
      if (data.id && rows.some(row => row.id === data.id)) {
        throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: '_id_' } });
      }
      const row = { id: `auto-${rows.length}`, createdAt: new Date(), ...data };
      rows.push(row);
      return row;
    });
    mockFindFirst.mockReset().mockImplementation(async ({ where }) =>
      rows.find(row => row.id === where.id && row.userId === where.userId) ?? null
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('A new entry keeps its id and written time', async () => {
    const res = await POST(post(body()));

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ id: ID, createdAt: '2026-12-16T21:00:00.000Z' });
    expect(rows).toEqual([expect.objectContaining({ id: ID, userId: 'user-1', createdAt: new Date(WRITTEN) })]);
  });

  it('the same id sent again from another focus creates no second entry and keeps the first focus', async () => {
    await POST(post(body({ focus: 'Career Capital' })));
    const second = await POST(post(body({ focus: 'Job search' })));

    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ id: ID, focus: 'Career Capital' });
    expect(rows).toHaveLength(1);
  });

  it('The same id sent twice creates one entry (in turn)', async () => {
    await POST(post(body()));
    const second = await POST(post(body({ whatWentWell: 'Changed', timestamp: WRITTEN + 1000 })));

    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ id: ID, whatWentWell: 'Shipped it', createdAt: '2026-12-16T21:00:00.000Z' });
    expect(rows).toHaveLength(1);
    expect(rows[0].whatWentWell).toBe('Shipped it');
  });

  it('The same id sent twice creates one entry (together)', async () => {
    const replies = await Promise.all([POST(post(body())), POST(post(body()))]);

    expect(replies.map(res => res.status).sort()).toEqual([200, 201]);
    for (const res of replies) expect((await res.json()).id).toBe(ID);
    expect(rows).toHaveLength(1);
  });

  it("Another user's id reveals nothing", async () => {
    await POST(post(body({ whatWentWell: 'Private to A' })));
    signInAs('user-2');

    const res = await POST(post(body({ expectedUserId: 'user-2' })));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Could not save the entry' });
    expect(rows).toEqual([expect.objectContaining({ userId: 'user-1', whatWentWell: 'Private to A' })]);
  });

  it('A different expected account is refused and nothing is stored', async () => {
    const res = await POST(post(body({ expectedUserId: 'user-2' })));

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'wrong-account' });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockFindFirst).not.toHaveBeenCalled();
  });

  it.each([
    ['a short id', { id: 'abc' }],
    ['an upper-case id', { id: ID.toUpperCase() }],
    ['a number as id', { id: 5 }],
    ['an empty id', { id: '' }],
    ['a null id', { id: null }],
    ['a text time', { timestamp: 'yesterday' }],
    ['a fractional time', { timestamp: 1.5 }],
    ['a missing time', { timestamp: undefined }],
    ['a missing expected account', { expectedUserId: undefined }],
    ['a number as expected account', { expectedUserId: 1 }],
  ])('A malformed id or time is refused (%s)', async (_case, extra) => {
    const res = await POST(post(body(extra)));

    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['more than 5 minutes ahead', NOW.getTime() + 5 * 60_000 + 1],
    ['before 2020, from a reset clock', 0],
    ['beyond any valid date', Number.MAX_SAFE_INTEGER],
  ])('A future time becomes the server time (%s)', async (_case, timestamp) => {
    const res = await POST(post(body({ timestamp })));

    expect(res.status).toBe(201);
    expect(rows[0].createdAt).toEqual(NOW);
  });

  it('a clock up to 5 minutes fast keeps its written time', async () => {
    const timestamp = NOW.getTime() + 5 * 60_000;
    await POST(post(body({ timestamp })));
    expect(rows[0].createdAt).toEqual(new Date(timestamp));
  });

  it('A request without id and time saves as today', async () => {
    const res = await POST(post({ whatWentWell: 'Old client' }));

    expect(res.status).toBe(201);
    const { data } = mockCreate.mock.calls[0][0];
    expect(data).not.toHaveProperty('id');
    expect(data).not.toHaveProperty('createdAt');
  });

  it('a time without an id is ignored, as before', async () => {
    await POST(post({ whatWentWell: 'Old client', timestamp: WRITTEN }));
    expect(mockCreate.mock.calls[0][0].data).not.toHaveProperty('createdAt');
  });

  it('a failed lookup after a duplicate gives a clean 500', async () => {
    await POST(post(body()));
    mockFindFirst.mockRejectedValue(new Error('connection reset at 10.0.0.5'));

    const res = await POST(post(body()));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Could not save the entry' });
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
