/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/export/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ journalEntry: { findMany: jest.fn() } }));

const mockFindMany = prisma.journalEntry.findMany as jest.Mock;
let ip = 0;
const NY = encodeURIComponent('America/New_York');

function exportRequest(query = '') {
  ip += 1;
  return new NextRequest(`http://localhost/api/export${query}`, {
    headers: { 'x-forwarded-for': `10.4.0.${ip}` },
  });
}

function stored(createdAt: Date, fields: Record<string, unknown>) {
  return {
    id: `e-${createdAt.getTime()}`,
    userId: 'user-1',
    createdAt,
    updatedAt: createdAt,
    whatWentWell: '',
    whatILearned: '',
    whatWouldDoDifferently: '',
    nextStep: '',
    timeJournaling: '',
    customTitles: {},
    dynamicFields: {},
    ...fields,
  };
}

describe('GET /api/export', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
    mockFindMany.mockReset().mockResolvedValue([]);
  });

  afterEach(() => jest.restoreAllMocks());

  it('The export lists each entry with its answered questions', async () => {
    // Stored moments are exact; the file shows them in the user's time zone (New York, UTC-5 in December).
    mockFindMany.mockResolvedValue([
      stored(new Date(Date.UTC(2026, 11, 7, 15, 0, 0)), {
        whatWentWell: 'Shipped the fix',
        whatILearned: 'Closures',
        customTitles: { whatWentWell: 'Wins today' },
      }),
      stored(new Date(Date.UTC(2026, 11, 6, 2, 30, 15)), { nextStep: 'Apply to 3 jobs' }),
    ]);

    const res = await GET(exportRequest(`?tz=${NY}`));

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/markdown');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="journal-history-\d{4}\.\d{2}\.\d{2}\.\d{2}\.\d{2}\.md"$/
    );
    expect(mockFindMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, orderBy: { createdAt: 'desc' } });
    expect(await res.text()).toBe(
      [
        '## Journal Entry Monday, 12/7/2026, 10:00:00 AM',
        '<!-- jourin:entry {"v":1,"at":"2026-12-07T15:00:00.000Z","q":[["whatWentWell","Wins today"],["whatILearned","What did I learn today?"]]} -->',
        '',
        '### Wins today',
        'Shipped the fix',
        '',
        '### What did I learn today?',
        'Closures',
        '',
        '---',
        '',
        '## Journal Entry Saturday, 12/5/2026, 09:30:15 PM',
        '<!-- jourin:entry {"v":1,"at":"2026-12-06T02:30:15.000Z","q":[["nextStep","What’s my next step?"]]} -->',
        '',
        '### What’s my next step?',
        'Apply to 3 jobs',
        '',
        '---',
      ].join('\n')
    );
  });

  it('The export lists each entry with its answered questions: extra questions appear under their stored titles', async () => {
    mockFindMany.mockResolvedValue([
      stored(new Date(Date.UTC(2026, 11, 7, 15)), {
        dynamicFields: { customField_1: 'Ran 5k' },
        // customTitles[customField_1] is not the title; the title is stored under customField_1_title.
        customTitles: { customField_1: 'Not the title', customField_1_title: 'Exercise?' },
      }),
    ]);

    const text = await (await GET(exportRequest(`?tz=${NY}`))).text();

    expect(text).toContain('### Exercise?\nRan 5k\n');
    expect(text).not.toContain('Not the title');
  });

  it('names the file with the time in the user\'s time zone', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 8, 2, 30));

    const res = await GET(exportRequest(`?tz=${NY}`));

    expect(res.headers.get('content-disposition')).toBe('attachment; filename="journal-history-2026.12.07.21.30.md"');
  });

  it('Export by date range', async () => {
    const res = await GET(exportRequest(`?fromDate=2026-12-01&toDate=2026-12-05&tz=${NY}`));

    expect(res.status).toBe(200);
    // Whole days in the user's time zone: from local midnight on the 1st up to (not including) local midnight on the 6th.
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', createdAt: { gte: new Date(Date.UTC(2026, 11, 1, 5)), lt: new Date(Date.UTC(2026, 11, 6, 5)) } },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('uses local day bounds across a DST change', async () => {
    await GET(exportRequest(`?fromDate=2026-03-08&toDate=2026-03-08&tz=${NY}`));

    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', createdAt: { gte: new Date(Date.UTC(2026, 2, 8, 5)), lt: new Date(Date.UTC(2026, 2, 9, 4)) } },
      orderBy: { createdAt: 'desc' },
    });
  });

  it.each([
    ['no time zone', '?fromDate=2026-12-01'],
    ['an unknown time zone', '?tz=Mars%2FOlympus'],
    ['a malformed date', `?tz=${NY}&fromDate=12/01/2026`],
  ])('refuses an export request with %s', async (_case, query) => {
    const res = await GET(exportRequest(query));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid export request' });
    expect(mockFindMany).not.toHaveBeenCalled();
  });

  it('A signed-out export is refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await GET(exportRequest());

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(mockFindMany).not.toHaveBeenCalled();
  });
});
