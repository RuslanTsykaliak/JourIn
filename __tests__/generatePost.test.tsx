// US051: one "Generate Post" button saves the reflection, builds the Post Prompt and, signed in, writes the post.
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Home from '../app/page';
import { useSession } from 'next-auth/react';
import { OUTBOX_PREFIX } from '@/modules/reflection/adapters/localEntryOutbox';
import { questionsReply, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));

const PLACEHOLDER = 'Reflect on your achievements and positive experiences...';
const SAVED = '✓ Reflection saved';
const WRITING = 'Writing your post...';
const FAILED = "We couldn't write your post.";
const UNAVAILABLE = "jourIn AI isn't available right now. Open your prompt in another AI chat.";
const TOO_LONG = 'This reflection is too long for jourIn AI. Open your prompt in another AI chat.';
const LINKEDIN = 'Copy post and open LinkedIn';
const SIGN_IN_LINE = 'Sign in to get your post written here';

type Body = Record<string, unknown> & { id: string; timestamp: number; expectedUserId: string; whatWentWell: string };
type Reply = { ok: boolean; status: number; json: () => Promise<unknown> };
const reply = (status: number, body: unknown = {}): Reply => ({ ok: status < 300, status, json: async () => body });
const never = () => new Promise<Reply>(() => {});
/** A reply the test sends when it wants to. */
function later() {
  let send!: (value: Reply) => void;
  const promise = new Promise<Reply>(resolve => (send = resolve));
  return { promise, send };
}

let rows: (Body & { createdAt: string })[];
let sent: Body[];
let aiCalls: { entry: Record<string, string>; customTitles: Record<string, string>; promptTemplate: string }[];
let save: (body: Body) => Promise<Reply> | Reply;
let generate: () => Promise<Reply> | Reply;
let clipboard: jest.Mock;
let endTest: () => void;
let testEnd: Promise<Reply>;

function storeRow(body: Body): Reply {
  const row = { ...body, createdAt: new Date(body.timestamp).toISOString() };
  rows.push(row);
  return reply(201, row);
}

const signIn = () => (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'a' } }, status: 'authenticated' });
const asGuest = () => (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });

const field = () => screen.findByPlaceholderText(PLACEHOLDER) as Promise<HTMLTextAreaElement>;
const generateButton = () => screen.getByRole('button', { name: 'Generate Post' });
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
async function write(text: string) {
  fireEvent.change(await field(), { target: { value: text } });
}
async function submit(text: string) {
  await write(text);
  fireEvent.click(generateButton());
}
function blockBackups() {
  const real = localStorage.setItem;
  return jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key.startsWith(OUTBOX_PREFIX)) throw new Error('QuotaExceededError');
    real(key, value);
  });
}
const status = () => screen.getByTestId('post-status');
const noAnchorNavigation = (event: MouseEvent) => {
  if ((event.target as HTMLElement).closest('a')) event.preventDefault(); // jsdom can't open tabs
};

describe('Generate Post', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    rows = [];
    sent = [];
    aiCalls = [];
    testEnd = new Promise(resolve => (endTest = () => resolve(reply(401))));
    save = storeRow;
    generate = () => reply(200, { post: 'An AI post' });
    signIn();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    clipboard = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: clipboard }, configurable: true });
    document.addEventListener('click', noAnchorNavigation);
    global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
      const post = options?.method === 'POST';
      if (url === '/api/journal' && post) {
        const body = JSON.parse(options!.body as string);
        sent.push(body);
        return Promise.race([save(body), testEnd]);
      }
      if (url === '/api/journal') return reply(200, [...rows].reverse());
      if (url === '/api/questions') return reply(200, questionsReply());
      if (url === '/api/streak') return reply(200, { streak: 1 });
      if (url === '/api/generate/db') {
        aiCalls.push(JSON.parse(options!.body as string));
        return Promise.race([generate(), testEnd]);
      }
      return reply(200, {});
    }) as unknown as typeof fetch;
  });

  afterEach(async () => {
    jest.useRealTimers();
    endTest();
    await settle();
    document.removeEventListener('click', noAnchorNavigation);
    jest.restoreAllMocks();
  });

  it('One click saves the entry and writes the post', async () => {
    render(<Home />);
    await submit('Shipped the fix');

    expect(await screen.findByText('An AI post')).toBeInTheDocument();
    expect(rows.map(row => row.whatWentWell)).toEqual(['Shipped the fix']);
    expect(aiCalls).toHaveLength(1);
    expect(aiCalls[0].entry.whatWentWell).toBe('Shipped the fix');
    expect(screen.queryByRole('button', { name: /generate post prompt/i })).not.toBeInTheDocument();
  });

  it('The page does not scroll when the result opens', async () => {
    const scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
    render(<Home />);
    await submit('Shipped the fix');
    await screen.findByText('An AI post');

    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(screen.getByTestId('post-result')).not.toContainElement(document.activeElement as HTMLElement);
  });

  it('Show prompt opens and hides the prompt above the post', async () => {
    render(<Home />);
    await submit('Shipped the fix');
    const post = await screen.findByText('An AI post');
    expect(screen.queryByText(/What went well today\?: Shipped the fix/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show prompt' }));
    const prompt = screen.getByText(/What went well today\?: Shipped the fix/);
    expect(prompt.compareDocumentPosition(post) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide prompt' })).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Hide prompt' }));
    expect(screen.queryByText(/What went well today\?: Shipped the fix/)).not.toBeInTheDocument();
    expect(screen.getByText('An AI post')).toBeInTheDocument();
  });

  it.each([
    ['Claude', /^Claude$/, 'https://claude.ai/new'],
    ['ChatGPT', /^ChatGPT already typed in$/, 'https://chatgpt.com/?q='],
    ['Gemini', /^Gemini$/, 'https://gemini.google.com/app'],
  ])('%s opens in a new tab and the prompt is copied', async (chat, name, href) => {
    render(<Home />);
    await submit('Shipped the fix');
    await screen.findByText('An AI post');
    const menuButton = screen.getByRole('button', { name: /Open in Chat/ });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton);
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    const line = screen.getByText('We copy your prompt. Paste it into the chat.');
    expect(line.closest('a')).toBeNull(); // plain text, seen before choosing
    const link = screen.getByRole('link', { name });
    expect(line.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toMatch(/noopener/);
    expect(link).toHaveAccessibleDescription('We copy your prompt. Paste it into the chat.');
    expect(link.textContent).toBe(chat === 'ChatGPT' ? 'ChatGPT already typed in' : chat); // a real space, as Chrome reads it
    if (chat === 'ChatGPT') {
      expect(new URL(link.getAttribute('href')!).searchParams.get('q')).toContain('What went well today?: Shipped the fix');
    } else {
      expect(link).toHaveAttribute('href', href); // opens empty: the user pastes
    }

    fireEvent.click(link);
    expect(clipboard).toHaveBeenCalledTimes(1);
    expect(clipboard.mock.calls[0][0]).toContain('What went well today?: Shipped the fix');
    expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    expect(await screen.findByText('Copied!')).toBeInTheDocument();
  });

  it('ChatGPT has no "already typed in" note when the prompt is too long for the link', async () => {
    render(<Home />);
    await submit('ж'.repeat(1_000)); // 6 characters each in a link: over 6,000
    await screen.findByText('An AI post');
    fireEvent.click(screen.getByRole('button', { name: /Open in Chat/ }));

    const link = screen.getByRole('link', { name: /ChatGPT/ });
    expect(link.textContent).toBe('ChatGPT');
    expect(link).toHaveAttribute('href', 'https://chatgpt.com/');
  });

  it('A finished post cannot be generated again', async () => {
    render(<Home />);
    await submit('Shipped the fix');
    await screen.findByText('An AI post');
    await settle();

    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    expect(generateButton()).toBeDisabled(); // the fields are empty: a new post needs a new reflection
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
    expect(aiCalls).toHaveLength(1);
  });

  it('A guest can use the prompt but jourIn AI is not called', async () => {
    asGuest();
    render(<Home />);
    await submit('Guest thought');

    expect(await screen.findByRole('button', { name: 'Show prompt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy prompt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open in Chat/ })).toBeInTheDocument();
    expect(screen.getByText(SAVED)).toBeInTheDocument();
    await settle();
    expect(aiCalls).toEqual([]);
    expect(screen.queryByText(WRITING)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: LINKEDIN })).not.toBeInTheDocument();
    expect(status()).toHaveTextContent('');
  });

  it('The post is written while the entry is only backed up', async () => {
    save = never;
    render(<Home />);
    await submit('Database is slow');

    expect(await screen.findByText('An AI post')).toBeInTheDocument();
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument();
    expect(screen.queryByText('Saving your reflection...')).not.toBeInTheDocument(); // the backup is enough
    expect(rows).toEqual([]);
  });

  it('No post is written when the entry is neither saved nor backed up', async () => {
    save = () => reply(500);
    blockBackups();
    render(<Home />);
    await submit('Nowhere to go');

    expect(await screen.findByRole('alert')).toHaveTextContent(/Your entry was not saved/);
    expect(await field()).toHaveValue('Nowhere to go');
    await settle();
    expect(aiCalls).toEqual([]);
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show prompt' })).toBeInTheDocument(); // the prompt is still there
  });

  it('Reflection saved appears only after the save succeeds', async () => {
    const answer = later();
    save = () => answer.promise;
    render(<Home />);
    await submit('Saved soon');
    await screen.findByText('An AI post');
    expect(screen.queryByText(SAVED)).not.toBeInTheDocument();

    await act(async () => answer.send(storeRow(sent[0])));
    expect(await screen.findByText(SAVED)).toBeInTheDocument();
  });

  describe('Copy post and open LinkedIn', () => {
    const LINE = 'We copy your post. Paste it on LinkedIn.';
    const BLOCKED = "We couldn't copy your post. Select it above and copy it yourself.";
    const link = () => screen.getByRole('link', { name: LINKEDIN });
    /** Clicks like a user, and says whether our code stopped the browser from opening the link. */
    function click() {
      let prevented = true;
      document.removeEventListener('click', noAnchorNavigation);
      // On window: after React, before the browser opens the link.
      window.addEventListener('click', event => { prevented = event.defaultPrevented; event.preventDefault(); }, { once: true });
      link().click();
      return prevented;
    }
    async function openPost() {
      render(<Home />);
      await submit('Shipped the fix');
      await screen.findByText('An AI post');
    }

    it('One click copies the post and opens LinkedIn in a new tab', async () => {
      await openPost();
      expect(link()).toHaveAttribute('href', 'https://www.linkedin.com/');
      expect(link()).toHaveAttribute('target', '_blank');
      expect(link()).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link()).toHaveAccessibleDescription(LINE);
      // Between the post and the link, so it is not missed below the window.
      const line = screen.getByText(LINE);
      expect(screen.getByText('An AI post').compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(line.compareDocumentPosition(link())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(clipboard).not.toHaveBeenCalled();

      act(() => {
        expect(click()).toBe(false);
        // Inside the click: Safari blocks a copy that starts later.
        expect(clipboard.mock.calls).toEqual([['An AI post']]);
      });
      await settle();
      expect(screen.getByText(LINE)).toBeInTheDocument();
      expect(screen.queryByText('Copied!')).not.toBeInTheDocument();
    });

    it('The LinkedIn button appears only with a post', async () => {
      const answer = later();
      generate = () => answer.promise;
      render(<Home />);
      await submit('Shipped the fix');
      await screen.findByText(WRITING);
      expect(screen.queryByRole('link', { name: LINKEDIN })).not.toBeInTheDocument();
      await act(async () => answer.send(reply(500)));
      await screen.findByText(FAILED);
      expect(screen.queryByRole('link', { name: LINKEDIN })).not.toBeInTheDocument();
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();

      generate = () => reply(200, { post: 'An AI post' });
      fireEvent.click(screen.getByRole('button', { name: 'Try again to write your post' }));
      const post = await screen.findByText('An AI post');
      expect(post.compareDocumentPosition(link())).toBe(Node.DOCUMENT_POSITION_FOLLOWING); // under the post
      expect(link().closest('form')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Copy post' })).not.toBeInTheDocument();
    });

    it('The post stays in jourIn after LinkedIn opens', async () => {
      await openPost();
      act(() => void click());
      await settle();
      expect(screen.getByText('An AI post')).toBeInTheDocument();
      expect(link()).toBeInTheDocument();
      expect(aiCalls).toHaveLength(1);
      expect(sent).toHaveLength(1);
    });

    it.each([
      ['the browser refuses', { writeText: jest.fn(() => Promise.reject(new Error('NotAllowedError'))) }],
      ['there is no clipboard', undefined],
    ])('When copying is blocked, LinkedIn opens and the page says how to copy (%s)', async (_case, blocked) => {
      Object.defineProperty(navigator, 'clipboard', { value: blocked, configurable: true });
      await openPost();
      const line = screen.getByText(LINE);
      expect(line).toHaveAttribute('aria-live', 'polite'); // the change is read aloud
      expect(line).not.toHaveClass('text-yellow-100');
      jest.useFakeTimers();
      let prevented = true;
      act(() => { prevented = click(); });
      await act(() => jest.advanceTimersByTimeAsync(0));
      expect(prevented).toBe(false);
      expect(screen.getByText(BLOCKED)).toBe(line); // the same element: a new one would not be read aloud
      expect(line).toHaveClass('bg-yellow-900/60', 'text-yellow-100');
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();
      expect(screen.queryByText('Failed to copy')).not.toBeInTheDocument();

      // It waits for the user to come back from LinkedIn, also when they copy the prompt meanwhile.
      fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
      await act(() => jest.advanceTimersByTimeAsync(60_000));
      expect(screen.getByText(BLOCKED)).toBeInTheDocument();

      // The next click works.
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: clipboard }, configurable: true });
      act(() => void click());
      await act(() => jest.advanceTimersByTimeAsync(0));
      expect(clipboard).toHaveBeenLastCalledWith('An AI post');
      expect(screen.getByText(LINE)).toBeInTheDocument();
      expect(screen.queryByText(BLOCKED)).not.toBeInTheDocument();
    });

    it('A guest still has Open in Chat and no LinkedIn button', async () => {
      asGuest();
      render(<Home />);
      await submit('Guest thought');
      expect(await screen.findByRole('button', { name: /Open in Chat/ })).toBeInTheDocument();
      await settle();
      expect(screen.queryByRole('link', { name: LINKEDIN })).not.toBeInTheDocument();
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    });
  });

  it('Writing your post shows while the AI works', async () => {
    const answer = later();
    generate = () => answer.promise;
    render(<Home />);
    await submit('Shipped the fix');

    expect(await screen.findByText(WRITING)).toBeInTheDocument();
    expect(status()).toHaveAttribute('role', 'status');
    await act(async () => answer.send(reply(200, { post: 'An AI post' })));
    await screen.findByText('An AI post');
    expect(screen.queryByText(WRITING)).not.toBeInTheDocument();
    expect(status()).not.toContainElement(screen.getByText('An AI post')); // not read aloud as a status
  });

  it('Try again after a failure writes the post without a second entry', async () => {
    generate = () => reply(500, { error: 'Failed to generate post' });
    render(<Home />);
    await submit('Shipped the fix');
    expect(await screen.findByText(FAILED)).toBeInTheDocument();

    generate = () => reply(200, { post: 'An AI post' });
    const tryAgain = screen.getByRole('button', { name: 'Try again to write your post' });
    act(() => {
      tryAgain.click();
      tryAgain.click(); // a double click asks once
    });

    expect(await screen.findByText('An AI post')).toBeInTheDocument();
    expect(aiCalls).toHaveLength(2);
    expect(sent).toHaveLength(1);
    expect(rows).toHaveLength(1);
    expect(status()).toHaveFocus();
  });

  it('The third failure points to another AI chat', async () => {
    generate = () => reply(500, { error: 'Failed to generate post' });
    render(<Home />);
    await submit('Shipped the fix');
    for (let attempt = 2; attempt <= 3; attempt += 1) {
      fireEvent.click(await screen.findByRole('button', { name: 'Try again to write your post' }));
      await waitFor(() => expect(aiCalls).toHaveLength(attempt));
    }

    expect(await screen.findByText(UNAVAILABLE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again to write your post' })).not.toBeInTheDocument();
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open in Chat/ })).toBeInTheDocument();
    expect(aiCalls).toHaveLength(3);
  });

  it('Writing stops after 30 seconds and can be tried again', async () => {
    render(<Home />);
    await field();
    await settle();
    jest.useFakeTimers();
    generate = never;
    await submit('Slow AI');

    await act(() => jest.advanceTimersByTimeAsync(29_999));
    expect(screen.getByText(WRITING)).toBeInTheDocument();
    await act(() => jest.advanceTimersByTimeAsync(1));
    expect(screen.getByText(FAILED)).toBeInTheDocument();

    generate = () => reply(200, { post: 'An AI post' });
    fireEvent.click(screen.getByRole('button', { name: 'Try again to write your post' }));
    await act(() => jest.advanceTimersByTimeAsync(10));
    expect(screen.getByText('An AI post')).toBeInTheDocument();
    expect(rows).toHaveLength(1);
  });

  it('A cut-off post counts as a failed attempt', async () => {
    generate = () => reply(500, { error: 'Failed to generate post' }); // what the route answers for a cut-off post
    render(<Home />);
    await submit('Shipped the fix');

    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again to write your post' })).toBeInTheDocument();
  });

  describe('A reflection too long for jourIn AI is saved and points to another AI chat', () => {
    const expectTooLong = async () => {
      expect(await screen.findByText(TOO_LONG)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again to write your post' })).not.toBeInTheDocument();
      await waitFor(() => expect(rows).toHaveLength(1));
    };

    it('A reflection too long for jourIn AI is saved and points to another AI chat', async () => {
      localStorage.setItem(
        'jourin_current_draft',
        JSON.stringify({ whatWentWell: 'a'.repeat(15_000), whatILearned: 'b'.repeat(15_000) })
      );
      render(<Home />);
      await field();
      fireEvent.click(generateButton());
      await expectTooLong();
      expect(aiCalls).toEqual([]); // known in the browser: nothing is sent
    });

    it('the server says it is too long', async () => {
      generate = () => reply(413, { error: 'Entry is too long to turn into a post' });
      render(<Home />);
      await submit('Shipped the fix');
      await expectTooLong();
      expect(aiCalls).toHaveLength(1);
    });
  });

  it('A guest sees the sign-in line before clicking', async () => {
    asGuest();
    render(<Home />);
    await field();

    expect(screen.getByRole('link', { name: SIGN_IN_LINE })).toHaveAttribute('href', '/auth');
    expect(
      screen.getByText('For professional stories you want to share. AI turns your reflection into a post.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /log in to generate/i })).not.toBeInTheDocument();
  });

  it('a signed-in user does not see the sign-in line', async () => {
    render(<Home />);
    await field();
    expect(screen.queryByText(SIGN_IN_LINE)).not.toBeInTheDocument();
    expect(
      screen.getByText('For professional stories you want to share. AI turns your reflection into a post.')
    ).toBeInTheDocument();
  });

  it('A new reflection removes the old post', async () => {
    render(<Home />);
    await submit('First');
    await screen.findByText('An AI post');
    fireEvent.click(screen.getByRole('button', { name: 'Show prompt' }));

    generate = never;
    await submit('Second');
    expect(screen.queryByText('An AI post')).not.toBeInTheDocument();
    expect(await screen.findByText(WRITING)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show prompt' })).toBeInTheDocument(); // the new prompt starts hidden
  });

  it('A late post never appears under a newer entry', async () => {
    const answers: ((text: string) => void)[] = [];
    generate = () => new Promise(resolve => answers.push(text => resolve(reply(200, { post: text }))));
    render(<Home />);
    for (const text of ['First', 'Second']) {
      await submit(text);
      await waitFor(() => expect(answers).toHaveLength(text === 'First' ? 1 : 2));
    }
    await act(async () => answers[0]('Older post'));
    expect(screen.queryByText('Older post')).not.toBeInTheDocument();
    expect(screen.getByText(WRITING)).toBeInTheDocument(); // the late failure or post of the first does not count
    await act(async () => answers[1]('Newer post'));
    expect(await screen.findByText('Newer post')).toBeInTheDocument();
    expect(screen.queryByText('Older post')).not.toBeInTheDocument();
  });

  it('Customize Prompt is inside the shown prompt', async () => {
    render(<Home />);
    await field();
    expect(screen.queryByRole('button', { name: 'Customize Prompt' })).not.toBeInTheDocument();

    await submit('First');
    await screen.findByText('An AI post');
    expect(screen.queryByRole('button', { name: 'Customize Prompt' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show prompt' }));
    const area = screen.getByTestId('shown-prompt');
    expect(within(area).getByText('Changes apply from your next post.')).toBeInTheDocument();

    fireEvent.click(within(area).getByRole('button', { name: 'Customize Prompt' }));
    fireEvent.change(screen.getByRole('textbox', { name: /prompt template/i }), {
      target: { value: 'Mine: {{whatWentWell}}' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save template/i }));
    expect(within(screen.getByTestId('shown-prompt')).getByText(/What went well today\?: First/)).toBeInTheDocument();

    await submit('Second');
    await waitFor(() => expect(aiCalls).toHaveLength(2));
    expect(aiCalls[0].promptTemplate).not.toBe('Mine: {{whatWentWell}}');
    expect(aiCalls[1].promptTemplate).toBe('Mine: {{whatWentWell}}');
  });

  it('Saving your reflection shows while a save without backup runs', async () => {
    blockBackups();
    const answer = later();
    save = () => answer.promise;
    render(<Home />);
    await submit('No backup');

    expect(await screen.findByText('Saving your reflection...')).toBeInTheDocument();
    expect(aiCalls).toEqual([]);
    await act(async () => answer.send(storeRow(sent[0])));

    expect(await screen.findByText('An AI post')).toBeInTheDocument();
    expect(screen.queryByText('Saving your reflection...')).not.toBeInTheDocument();
    expect(screen.getByText(SAVED)).toBeInTheDocument();
    expect(aiCalls).toHaveLength(1);
  });

  it('a save that finishes after a failed attempt does not try again by itself', async () => {
    const answer = later();
    save = () => answer.promise;
    generate = () => reply(500, { error: 'Failed to generate post' });
    render(<Home />);
    await submit('Shipped the fix');
    await screen.findByText(FAILED);

    await act(async () => answer.send(storeRow(sent[0])));
    await screen.findByText(SAVED);
    await settle();
    expect(aiCalls).toHaveLength(1);
    expect(screen.getByText(FAILED)).toBeInTheDocument();
  });

  it('a guest sees the result only after the save succeeded', async () => {
    asGuest();
    const real = localStorage.setItem;
    jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === 'jourin_past_entries') throw new Error('QuotaExceededError');
      real(key, value);
    });
    render(<Home />);
    await submit('Guest thought');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Your entry was not saved/);
    expect(screen.queryByRole('button', { name: 'Show prompt' })).not.toBeInTheDocument();
  });

  it('an empty template uses the default one, as on the server', async () => {
    asGuest();
    render(<Home />);
    await submit('First');
    fireEvent.click(await screen.findByRole('button', { name: 'Show prompt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Customize Prompt' }));
    fireEvent.change(screen.getByRole('textbox', { name: /prompt template/i }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save template/i }));

    await submit('Second');
    fireEvent.click(await screen.findByRole('button', { name: 'Show prompt' }));
    expect(screen.getByText(/What went well today\?: Second/)).toBeInTheDocument();
  });

  it('an answer the route refuses ends the attempts at once', async () => {
    generate = () => reply(400, { error: 'Invalid request' });
    render(<Home />);
    await submit('Shipped the fix');
    expect(await screen.findByText(UNAVAILABLE)).toBeInTheDocument();
    expect(aiCalls).toHaveLength(1);
  });

  it('Copy prompt copies the Post Prompt, and says so when copying fails', async () => {
    render(<Home />);
    await submit('Shipped the fix');
    await screen.findByText('An AI post');
    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    expect(clipboard.mock.calls[0][0]).toContain('What went well today?: Shipped the fix');

    clipboard.mockRejectedValue(new Error('Denied'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    expect(await screen.findByText('Failed to copy')).toBeInTheDocument();
  });

  it('the chat menu closes with Escape and gives focus back to its button', async () => {
    render(<Home />);
    await submit('Shipped the fix');
    await screen.findByText('An AI post');
    const menuButton = screen.getByRole('button', { name: /Open in Chat/ });
    fireEvent.click(menuButton);
    fireEvent.keyDown(screen.getByRole('link', { name: 'Claude' }), { key: 'Escape' });

    expect(screen.queryByRole('link', { name: 'Claude' })).not.toBeInTheDocument();
    expect(menuButton).toHaveFocus();
    fireEvent.click(menuButton);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('link', { name: 'Claude' })).not.toBeInTheDocument();
  });

  it('the chat menu closes when the focus leaves it, and a click on a link still copies', async () => {
    render(<Home />);
    await submit('Shipped the fix');
    await screen.findByText('An AI post');
    const menuButton = screen.getByRole('button', { name: /Open in Chat/ });
    fireEvent.click(menuButton);

    // Moving between the button and the links keeps it open; so does a click in a browser that doesn't focus links.
    fireEvent.blur(menuButton, { relatedTarget: screen.getByRole('link', { name: 'Claude' }) });
    fireEvent.blur(screen.getByRole('link', { name: 'Claude' }), { relatedTarget: null });
    fireEvent.click(screen.getByRole('link', { name: 'Gemini' }));
    expect(clipboard).toHaveBeenCalledTimes(1);

    fireEvent.click(menuButton);
    const gemini = screen.getByRole('link', { name: 'Gemini' });
    fireEvent.blur(gemini, { relatedTarget: screen.getByRole('button', { name: 'Copy prompt' }) }); // Tab past the last link
    expect(screen.queryByRole('link', { name: 'Gemini' })).not.toBeInTheDocument();
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
  });

  it('the post is shown in the normal font, with its line breaks', async () => {
    generate = () => reply(200, { post: 'Line one\n\nLine two <b>not bold</b>' });
    render(<Home />);
    await submit('Shipped the fix');
    const post = await screen.findByText(/Line one/);
    expect(post.tagName).not.toBe('PRE');
    expect(post.closest('pre')).toBeNull();
    expect(post).toHaveClass('whitespace-pre-wrap', 'break-words');
    expect(post.textContent).toBe('Line one\n\nLine two <b>not bold</b>');
    expect(post.querySelector('b')).toBeNull(); // escaped, never HTML
  });

  it('switching accounts drops the post that is being written', async () => {
    const answer = later();
    generate = () => answer.promise;
    const { rerender } = render(<Home />);
    await submit('Private to A');
    await screen.findByText(WRITING);

    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'b' } }, status: 'authenticated' });
    rerender(<Home />);
    await act(async () => answer.send(reply(200, { post: 'Post of A' })));
    await settle();
    expect(screen.queryByText('Post of A')).not.toBeInTheDocument();
    expect(screen.queryByText(WRITING)).not.toBeInTheDocument();

    signIn(); // back to A: the post is gone, not only hidden
    rerender(<Home />);
    await settle();
    expect(screen.queryByText('Post of A')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show prompt' })).not.toBeInTheDocument();
  });

  it('a goal too long for jourIn AI is not sent, even when the template leaves it out', async () => {
    localStorage.setItem('jourin_prompt_template', 'Write: {{journalEntries}}');
    localStorage.setItem('jourin_user_goal', JSON.stringify('g'.repeat(30_001)));
    render(<Home />);
    await submit('Shipped the fix');
    expect(await screen.findByText(TOO_LONG)).toBeInTheDocument();
    await waitFor(() => expect(rows).toHaveLength(1));
    expect(aiCalls).toEqual([]);
  });
});
