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
    mockFindMany.mockResolvedValue([
      stored(new Date(2026, 11, 7, 10, 0, 0), {
        whatWentWell: 'Shipped the fix',
        whatILearned: 'Closures',
        customTitles: { whatWentWell: 'Wins today' },
      }),
      stored(new Date(2026, 11, 5, 21, 30, 15), { nextStep: 'Apply to 3 jobs' }),
    ]);

    const res = await GET(exportRequest());

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/markdown');
    expect(res.headers.get('content-disposition')).toMatch(
      /^attachment; filename="journal-history-\d{4}\.\d{2}\.\d{2}\.\d{2}\.\d{2}\.md"$/
    );
    expect(mockFindMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, orderBy: { createdAt: 'desc' } });
    expect(await res.text()).toBe(
      [
        '## Journal Entry Monday, 12/7/2026, 10:00:00 AM',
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
        '',
        '### What’s my next step?',
        'Apply to 3 jobs',
        '',
        '---',
      ].join('\n')
    );
  });

  it.todo('The export lists each entry with its answered questions: extra questions appear under their stored titles');

  it('Export by date range', async () => {
    const res = await GET(exportRequest('?fromDate=2026-12-01&toDate=2026-12-05'));

    expect(res.status).toBe(200);
    // Today the range is read in the server's time zone (see the spec's QUESTIONS); this pins that behaviour.
    const end = new Date('2026-12-05');
    end.setHours(23, 59, 59, 999);
    expect(mockFindMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', createdAt: { gte: new Date('2026-12-01'), lte: end } },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('A signed-out export is refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const res = await GET(exportRequest());

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(mockFindMany).not.toHaveBeenCalled();
  });
});
