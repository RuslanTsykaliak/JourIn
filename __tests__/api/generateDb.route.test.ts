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
const { POST, maxDuration } = require('@/app/api/generate/db/route');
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

  it('counts an extra answer once, although its text is also sent with the titles', async () => {
    const answer = 'a'.repeat(16_000);
    const res = await POST(
      post({
        entry: { customField_1: answer, customField_1_title: 'Exercise?' },
        customTitles: { customField_1: answer, customField_1_title: 'Exercise?' },
      })
    );
    expect(res.status).toBe(200);
    expect(promptSent().split(answer)).toHaveLength(2);
  });

  it.each([
    [30_000, 200],
    [30_001, 413],
  ])('measures the built prompt: %i characters get %i', async (length, status) => {
    const promptTemplate = 'Write: {{journalEntries}}';
    const start = 'Write: Wins: ';
    const res = await POST(
      post({
        entry: { whatWentWell: 'a'.repeat(length - start.length) },
        customTitles: { whatWentWell: 'Wins' },
        promptTemplate,
      })
    );
    expect(res.status).toBe(status);
    expect(mockCreateCompletion).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
    if (status === 200) expect(promptSent()).toHaveLength(length);
  });

  it('a small request that repeats {{journalEntries}} is too long, and the AI is not called', async () => {
    const res = await POST(
      post({ entry: { whatWentWell: 'a'.repeat(20_000) }, promptTemplate: '{{journalEntries}}'.repeat(1_600) })
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'Entry is too long to turn into a post' });
    expect(mockCreateCompletion).not.toHaveBeenCalled();
  });

  it('chained placeholders in answers reach the AI as plain text', async () => {
    const entry: Record<string, string> = { f20: 'x'.repeat(100) };
    for (let i = 0; i < 20; i += 1) entry[`f${i}`] = `{{f${i + 1}}}{{f${i + 1}}}`;
    const res = await POST(post({ entry, promptTemplate: 'Write: {{f0}}' }));
    expect(res.status).toBe(200);
    expect(promptSent()).toBe('Write: {{f1}}{{f1}}');
  });

  it.each([
    ['an answer', { entry: { whatWentWell: 'x', whatILearned: 'a'.repeat(30_001) } }],
    ['a goal', { entry: { whatWentWell: 'x', userGoal: 'g'.repeat(30_001) } }],
    ['a title', { entry: { whatWentWell: 'x' }, customTitles: { whatWentWell: 't'.repeat(30_001) } }],
    ['the template', { entry: { whatWentWell: 'x' }, promptTemplate: 't'.repeat(30_001) }],
  ])('refuses %s over 30,000 characters without calling the AI', async (_case, body) => {
    const res = await POST(post(body));
    expect(res.status).toBe(400);
    expect(mockCreateCompletion).not.toHaveBeenCalled();
  });

  it('accepts a goal of exactly 30,000 characters that the template leaves out', async () => {
    const res = await POST(post({ entry: { whatWentWell: 'x', userGoal: 'g'.repeat(30_000) }, promptTemplate: '{{journalEntries}}' }));
    expect(res.status).toBe(200);
  });

  it('accepts a long goal or template while the built prompt fits', async () => {
    const goal = await POST(post({ entry: { whatWentWell: 'x', userGoal: 'g'.repeat(25_000) } }));
    const template = await POST(
      post({ entry: { whatWentWell: 'x' }, promptTemplate: `${'t'.repeat(25_000)} {{journalEntries}}` })
    );
    expect([goal.status, template.status]).toEqual([200, 200]);
  });

  it('A cut-off post counts as a failed attempt', async () => {
    mockCreateCompletion.mockResolvedValue({
      choices: [{ finish_reason: 'length', message: { content: 'A post that stops in the mid' } }],
    });
    const res = await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to generate post' });
  });

  it('returns a post the model finished', async () => {
    mockCreateCompletion.mockResolvedValue({ choices: [{ finish_reason: 'stop', message: { content: 'A post' } }] });
    const res = await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(await res.json()).toEqual({ post: 'A post' });
  });

  it("Groq's own 413 is answered as too long", async () => {
    mockCreateCompletion.mockRejectedValue(Object.assign(new Error('Request too large for org_123'), { status: 413 }));
    const res = await POST(post({ entry: { whatWentWell: 'x' } }));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: 'Entry is too long to turn into a post' });
  });

  it.each([400, 429, 503])('another Groq error (%i) stays a 500', async status => {
    mockCreateCompletion.mockRejectedValue(Object.assign(new Error('Groq'), { status }));
    expect((await POST(post({ entry: { whatWentWell: 'x' } }))).status).toBe(500);
  });

  it('asks Groq once per click and gives up after 25 seconds', async () => {
    const limit = new AbortController();
    const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    mockCreateCompletion.mockImplementation(
      (_body, { signal }) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('Request was aborted.'))))
    );

    const pending = POST(post({ entry: { whatWentWell: 'x' } }));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(mockCreateCompletion.mock.calls[0][1].maxRetries).toBe(0);
    expect(timeout).toHaveBeenCalledWith(25_000);
    limit.abort();

    const res = await pending;
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to generate post' });
    expect(mockCreateCompletion).toHaveBeenCalledTimes(1);
  });

  it('allows the host to run the route for 30 seconds', () => {
    expect(maxDuration).toBe(30);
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
