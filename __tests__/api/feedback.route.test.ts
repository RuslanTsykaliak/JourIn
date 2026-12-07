/** @jest-environment node */
import { POST } from '@/app/api/feedback/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ feedback: { create: jest.fn() } }));

const mockCreate = prisma.feedback.create as jest.Mock;

function post(body: unknown) {
  return new Request('http://localhost/api/feedback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/feedback', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue(null);
    mockCreate.mockReset().mockImplementation(({ data }) => Promise.resolve({ id: 'f1', ...data }));
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['signed in', { user: { id: 'user-1' } }, 'user-1'],
    ['signed out', null, undefined],
  ])('Feedback is stored (%s)', async (_case, session, userId) => {
    (getServerSession as jest.Mock).mockResolvedValue(session);

    const res = await POST(post({ content: 'Love it' }));

    expect(res.status).toBe(201);
    expect(mockCreate).toHaveBeenCalledWith({ data: { content: 'Love it', userId } });
    expect(await res.json()).toEqual(expect.objectContaining({ id: 'f1', content: 'Love it' }));
  });

  it('Empty feedback is refused', async () => {
    const res = await POST(post({ content: '' }));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Content is required' });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('A database error returns a generic message', async () => {
    mockCreate.mockRejectedValue(new Error('connection reset by peer at 10.0.0.5'));

    const res = await POST(post({ content: 'Love it' }));

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Something went wrong' });
  });
});
