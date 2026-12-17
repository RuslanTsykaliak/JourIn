/** @jest-environment node */
import { NextRequest } from 'next/server';
import { getServerSession } from 'next-auth/next';

const mockCreateCompletion = jest.fn();
jest.mock('groq-sdk', () =>
  jest.fn().mockImplementation(() => ({ chat: { completions: { create: mockCreateCompletion } } }))
);
jest.mock('@/app/auth/lib/auth', () => ({ authOptions: {} }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/app/lib/prisma', () => ({ journalEntry: { findMany: jest.fn() } }));

// Imported after the mocks so the route's Groq client is the mock.
const { POST } = require('@/app/api/generate/db/route');
const prisma = require('@/app/lib/prisma');

function post(body: unknown, ip = '10.2.0.1') {
  return new NextRequest('http://localhost/api/generate/db', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}

const promptSent = () => mockCreateCompletion.mock.calls[0][0].messages[0].content as string;

describe('POST /api/generate/db', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getServerSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } });
    mockCreateCompletion.mockReset().mockResolvedValue({ choices: [{ message: { content: 'A post' } }] });
  });

  afterEach(() => jest.restoreAllMocks());

  it('builds the post only from the entry just written', async () => {
    const res = await POST(
      post({
        entry: {
          whatWentWell: 'Fixed the save bug',
          timeJournaling: '9:00am - 10:00am deep work',
          customField_1: 'Ran 5k',
          customField_1_title: 'Exercise?',
          userGoal: 'Find a job',
        },
        customTitles: { whatWentWell: 'Wins' },
      })
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ post: 'A post' });
    const prompt = promptSent();
    expect(prompt).toContain('Wins: Fixed the save bug');
    expect(prompt).toContain('Time Journaling: 9:00am - 10:00am deep work');
    expect(prompt).toContain('Exercise?: Ran 5k');
    expect(prompt).toContain('Find a job');
    expect(prisma.journalEntry.findMany).not.toHaveBeenCalled();
  });

  it('rejects an empty entry without calling the AI', async () => {
    const res = await POST(post({ entry: { whatWentWell: '  ' } }));
    expect(res.status).toBe(400);
    expect(mockCreateCompletion).not.toHaveBeenCalled();
  });

  it('rejects field names that are not plain identifiers', async () => {
    const res = await POST(post({ entry: { 'a(b': 'x' } }));
    expect(res.status).toBe(400);
    expect(mockCreateCompletion).not.toHaveBeenCalled();
  });

  it('rejects a signed-out request', async () => {
    (getServerSession as jest.Mock).mockResolvedValue(null);
    const res = await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(res.status).toBe(401);
  });

  it('returns a clean 500 when the AI call fails', async () => {
    mockCreateCompletion.mockRejectedValue(new Error('upstream timeout with internal detail'));
    const res = await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to generate post' });
  });

  it('asks Groq for openai/gpt-oss-20b', async () => {
    await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(mockCreateCompletion.mock.calls[0][0].model).toBe('openai/gpt-oss-20b');
  });

  it("returns only the post text, never the model's reasoning", async () => {
    mockCreateCompletion.mockResolvedValue({
      choices: [{ message: { content: 'A post', reasoning: 'The user wants a post' } }],
    });
    const res = await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(mockCreateCompletion.mock.calls[0][0].include_reasoning).toBe(false);
    expect(await res.json()).toEqual({ post: 'A post' });
  });

  it.each([
    ['an empty string', { choices: [{ message: { content: '' } }] }],
    ['only whitespace', { choices: [{ message: { content: ' \n ' } }] }],
    ['null with reasoning', { choices: [{ message: { content: null, reasoning: 'The user wants a post' } }] }],
    ['no choices', { choices: [] }],
  ])('treats an empty answer from the model as a failure: %s', async (_case, completion) => {
    mockCreateCompletion.mockResolvedValue(completion);
    const res = await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to generate post' });
  });

  it('rejects input over the size cap without calling the AI', async () => {
    const res = await POST(post({ entry: { whatWentWell: 'a'.repeat(15_000), whatILearned: 'b'.repeat(15_001) } }));
    expect(res.status).toBe(413);
    expect(mockCreateCompletion).not.toHaveBeenCalled();
  });

  it('rate-limits repeated calls from one address', async () => {
    const ip = '10.2.9.9';
    const statuses: number[] = [];
    for (let i = 0; i < 101; i += 1) {
      statuses.push((await POST(post({ entry: { whatWentWell: 'x' } }, ip))).status);
    }
    expect(statuses.slice(0, 100).every(status => status === 200)).toBe(true);
    expect(statuses[100]).toBe(429);
  });
});
