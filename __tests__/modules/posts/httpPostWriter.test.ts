import { httpPostWriter, POST_TIMEOUT_MS } from '@/modules/posts/adapters/httpPostWriter';

const request = {
  entry: { whatWentWell: 'Fixed the bug', userGoal: 'Find a job' },
  customTitles: { whatWentWell: 'Wins' },
  promptTemplate: 'Write: {{journalEntries}}',
};
const reply = (status: number, body: unknown = {}) => ({ ok: status < 300, status, json: async () => body });
const answerWith = (value: unknown) => (global.fetch = jest.fn().mockResolvedValue(value));
const write = (signal = new AbortController().signal) => httpPostWriter.write(request, signal);

describe('httpPostWriter', () => {
  afterEach(() => jest.useRealTimers());

  it('sends the entry, titles and template to our route and returns the post', async () => {
    const fetch = answerWith(reply(200, { post: 'An AI post\n\n#growth' }));
    expect(await write()).toEqual({ kind: 'post', post: 'An AI post\n\n#growth' });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('/api/generate/db');
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(options.body)).toEqual(request);
  });

  it('413 means too long, whoever sent it', async () => {
    answerWith(reply(413, { error: 'Entry is too long to turn into a post' }));
    expect(await write()).toEqual({ kind: 'too-long' });
    answerWith({ ok: false, status: 413, json: () => Promise.reject(new SyntaxError('not JSON')) });
    expect(await write()).toEqual({ kind: 'too-long' });
  });

  it.each([401, 403, 429, 500, 504])('a %i is a failed attempt', async status => {
    answerWith(reply(status, { error: 'No', post: 'not a post' }));
    expect(await write()).toEqual({ kind: 'failed' });
  });

  it('a 400 from our route is a refusal: sending the same again would not help', async () => {
    answerWith(reply(400, { error: 'Invalid request' }));
    expect(await write()).toEqual({ kind: 'refused' });
  });

  it.each([
    ['no post', {}],
    ['null', null],
    ['an empty post', { post: ' \n ' }],
    ['a post that is not text', { post: { text: 'x' } }],
  ])('a 200 with %s is a failed attempt', async (_case, body) => {
    answerWith(reply(200, body));
    expect(await write()).toEqual({ kind: 'failed' });
  });

  it('a strange page is a failed attempt', async () => {
    answerWith({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('Unexpected token <')) });
    expect(await write()).toEqual({ kind: 'failed' });
  });

  it('no network is a failed attempt, not an exception', async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await write()).toEqual({ kind: 'failed' });
  });

  it.each([
    ['no reply', () => new Promise(() => {})],
    ['a reply that never ends', async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) })],
  ])('Writing stops after 30 seconds: %s', async (_case, answer) => {
    jest.useFakeTimers();
    const fetch = (global.fetch = jest.fn(answer) as jest.Mock);
    const settled = jest.fn();
    void write().then(settled);

    expect(POST_TIMEOUT_MS).toBe(30_000);
    await jest.advanceTimersByTimeAsync(29_999);
    expect(settled).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith({ kind: 'failed' });
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });

  it('cancelling stops the request', async () => {
    const fetch = (global.fetch = jest.fn(
      (_url, { signal }) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))))
    ) as jest.Mock);
    const controller = new AbortController();
    const pending = write(controller.signal);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);

    controller.abort();
    expect(await pending).toEqual({ kind: 'failed' });
  });

  it('a request cancelled before it starts is never sent', async () => {
    const fetch = answerWith(reply(200, { post: 'x' }));
    const controller = new AbortController();
    controller.abort();
    expect(await write(controller.signal)).toEqual({ kind: 'failed' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
