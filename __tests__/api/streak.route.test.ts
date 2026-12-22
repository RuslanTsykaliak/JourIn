/** @jest-environment node */
import { GET, POST } from '@/app/api/streak/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth/next';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ user: { findUnique: jest.fn(), update: jest.fn() } }));

const mockFindUnique = prisma.user.findUnique as jest.Mock;
const mockUpdate = prisma.user.update as jest.Mock;

// Noon local time, so "yesterday" and "two days ago" never cross a midnight by accident.
const NOW = new Date(2026, 11, 7, 12, 0, 0);
const daysAgo = (n: number) => new Date(2026, 11, 7 - n, 20, 0, 0);

describe('/api/streak', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1', email: 'ann@example.com' } });
    mockFindUnique.mockReset();
    mockUpdate.mockReset().mockImplementation(({ data }) => Promise.resolve({ id: 'user-1', ...data }));
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const savedStreak = () => mockUpdate.mock.calls[0][0].data;

  it.each([
    ['first save ever starts at 1', { streakCount: 0, lastCheckIn: null }, 1],
    ['a save the day after the last check-in adds 1', { streakCount: 6, lastCheckIn: daysAgo(1) }, 7],
    ['a second save on the same day keeps the count', { streakCount: 6, lastCheckIn: daysAgo(0) }, 6],
    ['a save after a missed day restarts at 1', { streakCount: 6, lastCheckIn: daysAgo(2) }, 1],
  ])('Signed-in streak is kept on the server (POST: %s)', async (_case, user, expected) => {
    mockFindUnique.mockResolvedValue({ id: 'user-1', ...user });

    const res = await POST();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ streak: expected });
    expect(savedStreak()).toEqual({ streakCount: expected, lastCheckIn: NOW });
  });

  it.each([
    ['last check-in yesterday keeps the count', daysAgo(1), 6],
    ['last check-in today keeps the count', daysAgo(0), 6],
    ['last check-in more than 1 day ago returns 0', daysAgo(2), 0],
  ])('Signed-in streak is kept on the server (GET: %s)', async (_case, lastCheckIn, expected) => {
    mockFindUnique.mockResolvedValue({ streakCount: 6, lastCheckIn });

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ streak: expected });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('Two entries in one day count as one streak day', async () => {
    let user: { streakCount: number; lastCheckIn: Date | null } = { streakCount: 6, lastCheckIn: daysAgo(1) };
    mockFindUnique.mockImplementation(async () => ({ id: 'user-1', ...user }));
    mockUpdate.mockImplementation(async ({ data }) => (user = { ...user, ...data }));

    // One entry in "Career Capital", another in "Job search", the same day.
    expect(await (await POST()).json()).toEqual({ streak: 7 });
    expect(await (await POST()).json()).toEqual({ streak: 7 });
  });

  it('Signed-out calls to user data are refused', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);

    const getRes = await GET();
    const postRes = await POST();

    expect(getRes.status).toBe(401);
    expect(postRes.status).toBe(401);
    expect(mockFindUnique).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
