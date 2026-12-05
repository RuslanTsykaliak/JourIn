/** @jest-environment node */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/journal/route';
import prisma from '@/app/lib/prisma';
import { getServerSession } from 'next-auth';

jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ journalEntry: { create: jest.fn() } }));

const mockCreate = prisma.journalEntry.create as jest.Mock;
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
});
