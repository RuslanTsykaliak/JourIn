/** @jest-environment node */
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/custom-titles/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth/next';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ user: { findUnique: jest.fn(), update: jest.fn() } }));

const mockFindUnique = prisma.user.findUnique as jest.Mock;
const mockUpdate = prisma.user.update as jest.Mock;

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
    mockFindUnique.mockReset();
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
      data: { customTitles, additionalFields: ['customField_1'] },
      select: { id: true, customTitles: true, additionalFields: true },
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

  // US026: POST still returns error.message in "details".
  it.todo('A database error returns a generic message');
});
