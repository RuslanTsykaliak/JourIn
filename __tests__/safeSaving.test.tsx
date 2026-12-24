// US048: a signed-in user's finished reflection is kept in this browser until the database has it (page level).
import React, { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Home from '../app/page';
import { useSession } from 'next-auth/react';
import { localEntryOutbox, OUTBOX_PREFIX } from '@/modules/reflection/adapters/localEntryOutbox';
import type { IdentifiedEntry } from '@/modules/reflection/domain/waitingEntries';
import { questionsReply, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));

const PLACEHOLDER = 'Reflect on your achievements and positive experiences...';
const BADGE = 'Not saved to database yet';
const QUIET_LINE = /Not saved to the database yet\. Your writing is kept in this browser/;
const ID = '6750a1b2c3d4e5f601234567';
const ID2 = '6750a1b2c3d4e5f601234568';

type Body = Record<string, unknown> & { id: string; timestamp: number; expectedUserId: string; whatWentWell: string };
type Row = Body & { userId: string; createdAt: string };
type Reply = { ok: boolean; status: number; json: () => Promise<unknown> };
const reply = (status: number, body: unknown = {}): Reply => ({ ok: status < 300, status, json: async () => body });
const never = () => new Promise<Reply>(() => {});

/** A small stand-in for the server: one table, one session cookie. */
let rows: Row[];
let cookieUser: string;
let sent: Body[];
let streakPosts: number;
let aiCalls: Body[];
let questions: { customTitles?: Record<string, string>; additionalFields?: string[] };
let history: () => Promise<Reply> | Reply;
let save: (body: Body) => Promise<Reply> | Reply;
let generate: () => Promise<Reply> | Reply;
/** Answers every unanswered save when its test is over: its real 15 s timer would otherwise resend it into a later test. */
let endTest: () => void;
let testEnd: Promise<Reply>;

/** What the real route does (US047). */
function storeRow(body: Body): Reply {
  if (body.expectedUserId !== cookieUser) return reply(403, { error: 'Another account is signed in', code: 'wrong-account' });
  const known = rows.find(row => row.id === body.id);
  if (known) return known.userId === cookieUser ? reply(200, known) : reply(409);
  const row = { ...body, userId: cookieUser, createdAt: new Date(body.timestamp).toISOString() };
  rows.push(row);
  return reply(201, row);
}

const signInAs = (id: string) => {
  cookieUser = id;
  (useSession as jest.Mock).mockReturnValue({ data: { user: { id } }, status: 'authenticated' });
};

const waitingEntry = (id: string, text: string, timestamp = Date.now()): IdentifiedEntry => ({
  id, timestamp, whatWentWell: text, whatILearned: '', whatWouldDoDifferently: '', nextStep: '', customTitles: {},
});
const backups = (userId = 'a') => localEntryOutbox.list(userId);
const field = () => screen.findByPlaceholderText(PLACEHOLDER) as Promise<HTMLTextAreaElement>;
const promptButton = () => screen.getByRole('button', { name: /^generate post$/i });
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });

async function write(text: string) {
  fireEvent.change(await field(), { target: { value: text } });
}
async function submit(text: string) {
  await write(text);
  fireEvent.click(promptButton());
}
function blockBackups() {
  const real = localStorage.setItem;
  return jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
    if (key.startsWith(OUTBOX_PREFIX)) throw new Error('QuotaExceededError');
    real(key, value);
  });
}

describe('Safe saving', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    rows = [];
    sent = [];
    testEnd = new Promise(resolve => (endTest = () => resolve(reply(401)))); // 401: no second attempt
    aiCalls = [];
    questions = {};
    streakPosts = 0;
    history = () => reply(200, rows.filter(row => row.userId === cookieUser).reverse());
    save = storeRow;
    generate = () => reply(200, { post: 'An AI post' });
    signInAs('a');
    jest.spyOn(console, 'error').mockImplementation(() => {});
    global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
      const post = options?.method === 'POST';
      if (url === '/api/journal' && post) {
        const body = JSON.parse(options!.body as string);
        sent.push(body);
        return Promise.race([save(body), testEnd]);
      }
      if (url === '/api/journal') return history();
      if (url === '/api/questions') return reply(200, questionsReply(questions));
      if (url === '/api/streak') {
        if (post) streakPosts += 1;
        return reply(200, { streak: streakPosts });
      }
      if (url === '/api/generate/db') {
        aiCalls.push(JSON.parse(options!.body as string));
        return generate();
      }
      return reply(200, {});
    }) as unknown as typeof fetch;
  });

  afterEach(async () => {
    jest.useRealTimers();
    endTest();
    await settle();
    jest.restoreAllMocks();
  });

  it('The fields clear only after the backup is written', async () => {
    save = never;
    render(<Home />);
    const textarea = await field();
    let textAtBackup: string | undefined;
    const realSetItem = localStorage.setItem;
    jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key.startsWith(OUTBOX_PREFIX)) textAtBackup = textarea.value;
      realSetItem(key, value);
    });

    await submit('Shipped the fix');

    expect(textAtBackup).toBe('Shipped the fix'); // still in the field while the backup was written
    expect(textarea).toHaveValue('');
    expect(JSON.parse(localStorage.getItem('jourin_current_draft')!).whatWentWell).toBe('');
    expect(backups().map(item => item.entry.whatWentWell)).toEqual(['Shipped the fix']);
    expect(screen.getByText('Shipped the fix')).toBeInTheDocument(); // in Your Journey, while still sending
    expect(screen.queryByText(BADGE)).not.toBeInTheDocument();
  });

  it('the backup goes once the server confirmed, and the entry stays', async () => {
    render(<Home />);
    await submit('Shipped the fix');
    await waitFor(() => expect(backups()).toEqual([]));
    expect(screen.getAllByText('Shipped the fix')).toHaveLength(1);
    expect(rows).toEqual([expect.objectContaining({ id: sent[0].id, userId: 'a', whatWentWell: 'Shipped the fix' })]);
    expect(streakPosts).toBe(1);
  });

  it('A blocked backup keeps the text until the server confirms', async () => {
    let confirm!: () => void;
    save = body => new Promise(resolve => (confirm = () => resolve(storeRow(body))));
    blockBackups();
    render(<Home />);
    await submit('Keep me here');
    await settle();
    expect(await field()).toHaveValue('Keep me here');
    expect(promptButton()).toBeDisabled();

    await act(async () => confirm());
    await waitFor(async () => expect(await field()).toHaveValue(''));
    expect(screen.getAllByText('Keep me here')).toHaveLength(1);
    expect(streakPosts).toBe(1);
  });

  it('trying again with unchanged text after a lost reply reuses the id and the time', async () => {
    save = body => {
      storeRow(body); // stored, but the reply never arrives
      throw new TypeError('Failed to fetch');
    };
    blockBackups();
    render(<Home />);
    await submit('Same text');
    expect(await screen.findByRole('alert')).toHaveTextContent(/not saved .*still here/);
    expect(await field()).toHaveValue('Same text');

    save = storeRow;
    fireEvent.click(promptButton());
    await waitFor(async () => expect(await field()).toHaveValue(''));
    expect(rows).toHaveLength(1);
    expect(new Set(sent.map(body => `${body.id} ${body.timestamp}`)).size).toBe(1);
    expect(screen.getAllByText('Same text')).toHaveLength(1);
  });

  it('our own 409 gives unchanged text a new id', async () => {
    save = () => reply(409, { error: 'Could not save the entry' }); // the id belongs to someone else
    blockBackups();
    render(<Home />);
    await submit('Same text, new id');
    await screen.findByRole('alert');
    save = storeRow;
    fireEvent.click(promptButton());
    await waitFor(() => expect(rows).toHaveLength(1));
    expect(sent).toHaveLength(2);
    expect(sent[1].id).not.toBe(sent[0].id);
    expect(rows[0].whatWentWell).toBe('Same text, new id');
  });

  it('a 409 from something in front of the server does not give unchanged text a new id', async () => {
    save = body => {
      storeRow(body);
      return reply(409); // no JSON error of ours
    };
    blockBackups();
    render(<Home />);
    await submit('Same id, please');
    await screen.findByRole('alert');
    save = storeRow;
    fireEvent.click(promptButton());
    await waitFor(async () => expect(await field()).toHaveValue(''));
    expect(rows).toHaveLength(1);
  });

  it('Edited text gets a new id after a failed save without a backup', async () => {
    save = () => reply(500);
    blockBackups();
    render(<Home />);
    await submit('First version');
    await screen.findByRole('alert');
    const firstId = sent[0].id;

    save = storeRow;
    await submit('Second version');
    await waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0]).toMatchObject({ whatWentWell: 'Second version' });
    expect(rows[0].id).not.toBe(firstId);
  });

  it('A second reflection can be submitted while the first is sending', async () => {
    const replies: (() => void)[] = [];
    save = body => new Promise(resolve => replies.push(() => resolve(storeRow(body))));
    render(<Home />);
    await submit('First');
    expect(await field()).toHaveValue('');
    await submit('Second');
    expect(sent.map(body => body.whatWentWell)).toEqual(['First', 'Second']);
    await write('Third, being written');

    await act(async () => replies[0]()); // the first one finishing must not touch the fields
    await act(async () => replies[1]());
    expect(await field()).toHaveValue('Third, being written');
    expect(rows).toHaveLength(2);
    expect(backups()).toEqual([]);
    const second = screen.getByText('Second');
    expect(second.compareDocumentPosition(screen.getByText('First')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a first save that finishes late does not unlock a second one without a backup', async () => {
    const replies: (() => void)[] = [];
    save = body => new Promise(resolve => replies.push(() => resolve(storeRow(body))));
    render(<Home />);
    await submit('First');
    blockBackups();
    await submit('Second, no backup');
    await act(async () => replies[0]());

    expect(await field()).toHaveValue('Second, no backup');
    expect(promptButton()).toBeDisabled();
  });

  it('two clicks before the page re-renders save one entry', async () => {
    render(<Home />);
    await write('Only once');
    const button = promptButton();
    act(() => {
      button.click();
      button.click();
    });
    await settle();
    expect(sent).toHaveLength(1);
    expect(rows).toHaveLength(1);
  });

  it('No answer twice shows the badge', async () => {
    render(<Home />);
    await field();
    await settle();
    jest.useFakeTimers();
    save = never;
    await submit('Into the void');

    await act(() => jest.advanceTimersByTimeAsync(29_999));
    expect(sent).toHaveLength(2);
    expect(screen.queryByText(BADGE)).not.toBeInTheDocument();
    await act(() => jest.advanceTimersByTimeAsync(1));

    expect(screen.getByText(BADGE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(screen.getByText(QUIET_LINE)).toBeInTheDocument();
    expect(screen.getByText('Into the void')).toBeInTheDocument();
    expect(sent).toHaveLength(2);
    expect(backups()).toHaveLength(1);
  });

  describe('A waiting entry is sent again on', () => {
    const expectSavedOnce = async (text: string) => {
      await waitFor(() => expect(screen.queryByText(BADGE)).not.toBeInTheDocument());
      expect(screen.queryByText(QUIET_LINE)).not.toBeInTheDocument();
      expect(screen.getAllByText(text)).toHaveLength(1);
      expect(rows.map(row => row.whatWentWell)).toEqual([text]);
      expect(backups()).toEqual([]);
    };

    it('A waiting entry is sent again on app open', async () => {
      localEntryOutbox.put('a', waitingEntry(ID, 'From last time'));
      render(<Home />);
      await waitFor(() => expect(rows).toHaveLength(1));
      await expectSavedOnce('From last time');
    });

    it('A waiting entry is sent again on reconnect', async () => {
      save = () => reply(500);
      render(<Home />);
      await submit('Offline thought');
      await screen.findByText(BADGE);
      save = storeRow;
      act(() => void window.dispatchEvent(new Event('online')));
      await expectSavedOnce('Offline thought');
    });

    it('A waiting entry is sent again on Try again', async () => {
      save = () => reply(500);
      render(<Home />);
      await submit('Once more');
      const tryAgain = await screen.findByRole('button', { name: 'Try again' });
      save = storeRow;
      fireEvent.click(tryAgain);
      await expectSavedOnce('Once more');
    });
  });

  it('a lost reply never duplicates: the entry in the history and its backup show once', async () => {
    const entry = waitingEntry(ID, 'Stored already');
    localEntryOutbox.put('a', entry);
    storeRow({ ...entry, expectedUserId: 'a' } as Body);
    render(<Home />);
    await waitFor(() => expect(backups()).toEqual([]));
    await settle();
    expect(rows).toHaveLength(1);
    expect(screen.getAllByText('Stored already')).toHaveLength(1);
  });

  it('waiting entries are sent one at a time, oldest first, and stop at the first failure', async () => {
    localEntryOutbox.put('a', waitingEntry(ID2, 'Newer', 2000));
    localEntryOutbox.put('a', waitingEntry(ID, 'Older', 1000));
    save = () => reply(429);
    render(<Home />);
    await waitFor(() => expect(sent).toHaveLength(1));
    await settle();
    expect(sent.map(body => body.whatWentWell)).toEqual(['Older']);

    save = storeRow;
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(rows).toHaveLength(2));
    expect(rows.map(row => row.whatWentWell)).toEqual(['Older', 'Newer']);
  });

  it.each([500, 403])('an entry the server always answers with %i does not block newer ones', async status => {
    localEntryOutbox.put('a', waitingEntry(ID, 'Always fails', 1000));
    localEntryOutbox.put('a', waitingEntry(ID2, 'Newer', 2000));
    save = body => (body.id === ID ? reply(status) : storeRow(body));
    render(<Home />);
    await waitFor(() => expect(rows.map(row => row.whatWentWell)).toEqual(['Newer']));
    await settle();
    expect(sent.map(body => body.whatWentWell)).toEqual(['Always fails', 'Always fails', 'Newer']);
    expect(backups().map(item => item.entry.id)).toEqual([ID]);
    expect(screen.getAllByText(BADGE)).toHaveLength(1);
  });

  it('a round tries each entry once when every one gets a 500', async () => {
    localEntryOutbox.put('a', waitingEntry(ID, 'Older', 1000));
    localEntryOutbox.put('a', waitingEntry(ID2, 'Newer', 2000));
    save = () => reply(500);
    render(<Home />);
    await waitFor(() => expect(sent).toHaveLength(4)); // two attempts each
    await settle();
    expect(sent).toHaveLength(4);
  });

  it.each<[string, () => Reply, number]>([
    ['the server cannot be reached', () => { throw new TypeError('Failed to fetch'); }, 2],
    ['a Wi-Fi login page answers', () => reply(200, {}), 2],
    ['the user is signed out', () => reply(401), 1],
    ['another account is signed in', () => reply(403, { code: 'wrong-account' }), 1],
  ])('a round stops when %s', async (_case, answer, attempts) => {
    localEntryOutbox.put('a', waitingEntry(ID, 'Older', 1000));
    localEntryOutbox.put('a', waitingEntry(ID2, 'Newer', 2000));
    save = answer;
    render(<Home />);
    await waitFor(() => expect(sent).toHaveLength(attempts));
    await settle();
    expect(sent.map(body => body.whatWentWell)).toEqual(Array(attempts).fill('Older'));
  });

  it('the connection returns during a running retry: the entry is sent again after it', async () => {
    localEntryOutbox.put('a', waitingEntry(ID, 'Back online'));
    const failures: (() => void)[] = [];
    save = () => new Promise((_, reject) => failures.push(() => reject(new TypeError('Failed to fetch'))));
    render(<Home />);
    await waitFor(() => expect(failures).toHaveLength(1));
    act(() => void window.dispatchEvent(new Event('online')));
    await act(async () => failures[0]());
    await waitFor(() => expect(failures).toHaveLength(2));
    save = storeRow;
    await act(async () => failures[1]());

    await waitFor(() => expect(rows).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText(BADGE)).not.toBeInTheDocument());
    expect(sent).toHaveLength(3);
  });

  it('Saving a new entry retries the older waiting ones', async () => {
    save = () => reply(500); // the database is down, the browser stays online
    render(<Home />);
    await submit('Older');
    await screen.findByText(BADGE);
    expect(sent.map(body => body.whatWentWell)).toEqual(['Older', 'Older']);

    save = storeRow; // the database is back; no 'online' event
    await submit('Newer');

    await waitFor(() => expect(rows.map(row => row.whatWentWell).sort()).toEqual(['Newer', 'Older']));
    await waitFor(() => expect(screen.queryByText(BADGE)).not.toBeInTheDocument());
    expect(sent.map(body => body.whatWentWell)).toEqual(['Older', 'Older', 'Newer', 'Older']);
    expect(backups()).toEqual([]);
  });

  it('The badge shows when the history cannot load', async () => {
    localEntryOutbox.put('a', waitingEntry(ID, 'Still here'));
    history = () => reply(500);
    save = () => reply(500);
    render(<Home />);
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
    expect(screen.getByText(BADGE)).toBeInTheDocument();
    expect(screen.getByText('Still here')).toBeInTheDocument();
  });

  it('A signed-out save asks to sign in again', async () => {
    save = () => reply(401, { error: 'Unauthorized' });
    render(<Home />);
    await submit('Session expired');
    expect(await screen.findByRole('link', { name: 'Sign in again' })).toHaveAttribute('href', '/auth');
    expect(screen.getByText(BADGE)).toBeInTheDocument();
    expect(backups()).toEqual([expect.objectContaining({ status: 'waiting' })]);
    expect(sent).toHaveLength(1);
  });

  it.each([400, 409])('A rejected entry offers Copy text and is not retried (%i)', async status => {
    save = () => reply(status, { error: 'No' });
    const first = render(<Home />);
    await submit('Refused');
    const badge = await screen.findByText(BADGE);
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    const card = badge.closest('[data-testid="unsaved-entry"]') as HTMLElement;
    expect(within(card).getByRole('button', { name: 'Copy Text' })).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('online')));
    await settle();
    first.unmount();

    render(<Home />); // a reload
    expect(await screen.findByText(BADGE)).toBeInTheDocument();
    await settle();
    expect(sent).toHaveLength(1);
    expect(backups()).toEqual([expect.objectContaining({ status: 'rejected' })]);
  });

  it('A backup never reaches another account', async () => {
    save = () => reply(500);
    const { rerender } = render(<Home />);
    await submit('Private to A');
    await screen.findByText(BADGE);

    cookieUser = 'b'; // another tab signs in as B; this tab does not know yet
    save = storeRow;
    const attempts = sent.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Another account is signed in/)).toBeInTheDocument();
    expect(sent).toHaveLength(attempts + 1); // no second attempt
    expect(rows).toEqual([]);
    expect(streakPosts).toBe(0);

    signInAs('b'); // now this tab notices
    rerender(<Home />);
    expect(screen.queryByText('Private to A')).not.toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(screen.queryByText('Private to A')).not.toBeInTheDocument();
    expect(screen.queryByText(BADGE)).not.toBeInTheDocument();
    expect(rows).toEqual([]);
    expect(backups('a')).toHaveLength(1);
    expect(backups('b')).toEqual([]);

    signInAs('a');
    rerender(<Home />);
    await waitFor(() => expect(rows).toEqual([expect.objectContaining({ userId: 'a' })]));
  });

  it("an entry of A that is confirmed after switching to B is not shown under B and does not move B's streak", async () => {
    let confirm!: () => void;
    save = body => new Promise(resolve => (confirm = () => resolve(storeRow(body))));
    const { rerender } = render(<Home />);
    await submit('Private to A');
    const answer = confirm;
    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'b' } }, status: 'authenticated' });
    rerender(<Home />);
    await act(async () => answer());
    await settle();
    expect(rows).toHaveLength(1);
    expect(screen.queryByText('Private to A')).not.toBeInTheDocument();
    expect(streakPosts).toBe(0);
  });

  it('Two tabs retrying save one entry', async () => {
    localEntryOutbox.put('a', waitingEntry(ID, 'In two tabs'));
    render(<Home />);
    render(<Home />);
    await waitFor(() => expect(sent).toHaveLength(2));
    await settle();
    expect(rows).toHaveLength(1);
    expect(backups()).toEqual([]);
    expect(screen.getAllByText('In two tabs')).toHaveLength(2); // once in each tab
    expect(screen.queryByText(BADGE)).not.toBeInTheDocument();
    expect(streakPosts).toBe(1);
  });

  it('an entry that another tab saved loses its badge here', async () => {
    save = () => reply(500);
    render(<Home />);
    await submit('Saved elsewhere');
    await screen.findByText(BADGE);
    const key = `${OUTBOX_PREFIX}a:${backups()[0].entry.id}`;
    const attempts = sent.length;

    localStorage.removeItem(key);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key, newValue: null })));

    expect(screen.queryByText(BADGE)).not.toBeInTheDocument();
    expect(screen.getAllByText('Saved elsewhere')).toHaveLength(1);
    expect(sent).toHaveLength(attempts);
  });

  it('React Strict Mode sends a waiting entry once', async () => {
    localEntryOutbox.put('a', waitingEntry(ID, 'Strict'));
    render(<StrictMode><Home /></StrictMode>);
    await waitFor(() => expect(rows).toHaveLength(1));
    await settle();
    expect(sent).toHaveLength(1);
    expect(screen.getAllByText('Strict')).toHaveLength(1);
    expect(streakPosts).toBe(1);
  });

  it('only one retry round runs at a time, also in Strict Mode and on reconnect', async () => {
    localEntryOutbox.put('a', waitingEntry(ID, 'Older', 1000));
    localEntryOutbox.put('a', waitingEntry(ID2, 'Newer', 2000));
    save = never;
    render(<StrictMode><Home /></StrictMode>);
    await waitFor(() => expect(sent).toHaveLength(1));
    act(() => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(sent.map(body => body.whatWentWell)).toEqual(['Older']);
  });

  it('reconnecting while the first attempt is still sending does not send the entry twice', async () => {
    save = never;
    render(<Home />);
    await submit('On its way');
    act(() => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(sent).toHaveLength(1);
  });

  it('A retry does not count the streak twice', async () => {
    save = body => {
      storeRow(body);
      return reply(500); // stored, but the confirmation is lost
    };
    render(<Home />);
    await submit('Counted once');
    await screen.findByText(BADGE);
    expect(streakPosts).toBe(0);

    save = storeRow;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(streakPosts).toBe(1));
    act(() => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(streakPosts).toBe(1);
    expect(rows).toHaveLength(1);
  });

  it('An entry saved on a later day does not move the streak', async () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    localEntryOutbox.put('a', waitingEntry(ID, 'Yesterday', yesterday.getTime()));
    render(<Home />);
    await waitFor(() => expect(rows).toHaveLength(1));
    await settle();
    expect(backups()).toEqual([]);
    expect(streakPosts).toBe(0);
  });

  it.each([['with a backup', false], ['with a blocked backup', true]])(
    'The prompt appears even when the save fails (%s)',
    async (_case, blocked) => {
      save = () => reply(500);
      if (blocked) blockBackups();
      render(<Home />);
      await submit('Prompt me');
      fireEvent.click(await screen.findByRole('button', { name: 'Show prompt' }));
      expect(screen.getByText(/What went well today\?: Prompt me/)).toBeInTheDocument();
      await settle();
      expect(rows).toEqual([]);
    }
  );

  it('Generate Post does not run when the entry fails to save', async () => {
    save = () => reply(500);
    blockBackups(); // with a backup the post is written anyway (US051)
    render(<Home />);
    await write('No post');
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));
    expect(await screen.findByText(/Your writing is still here/)).toBeInTheDocument();
    await settle();
    expect(aiCalls).toEqual([]);
  });

  it('a late AI post never replaces a newer one', async () => {
    const posts: ((text: string) => void)[] = [];
    generate = () => new Promise(resolve => posts.push(text => resolve(reply(200, { post: text }))));
    render(<Home />);
    for (const text of ['First', 'Second']) {
      await write(text);
      fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));
      await waitFor(() => expect(posts).toHaveLength(text === 'First' ? 1 : 2));
    }
    await act(async () => posts[0]('Older post'));
    expect(screen.queryByText('Older post')).not.toBeInTheDocument(); // the old result went with the new click
    await act(async () => posts[1]('Newer post'));
    expect(await screen.findByText('Newer post')).toBeInTheDocument();
    await act(async () => posts[0]('Older post'));
    expect(screen.queryByText('Older post')).not.toBeInTheDocument();
    expect(screen.getByText('Newer post')).toBeInTheDocument();
  });

  it('a slow streak check on app open does not hide the milestone a retried entry reached', async () => {
    const normalFetch = global.fetch as jest.Mock;
    const checks: (() => void)[] = [];
    global.fetch = jest.fn((url: string, options?: RequestInit) => {
      if (url !== '/api/streak') return normalFetch(url, options);
      if (options?.method === 'POST') return Promise.resolve(reply(200, { streak: 7 }));
      return new Promise(resolve => checks.push(() => resolve(reply(200, { streak: 6 }))));
    }) as unknown as typeof fetch;
    localEntryOutbox.put('a', waitingEntry(ID, 'Day seven'));
    render(<Home />);
    expect(await screen.findByText('Streak Milestone Achieved')).toBeInTheDocument();
    await act(async () => checks.forEach(finish => finish()));
    expect(screen.getByText('Streak Milestone Achieved')).toBeInTheDocument();
  });

  describe('An expired sign-in shows that entries are waiting without revealing them', () => {
    const LINE = /Sign in to see entries waiting to be saved/;
    const signOut = () => (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });

    it('An expired sign-in shows that entries are waiting without revealing them', async () => {
      save = () => reply(401);
      const { rerender } = render(<Home />);
      await submit('Private to A');
      await screen.findByText(BADGE);
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();

      signOut(); // the app notices that the sign-in expired
      rerender(<Home />);
      const line = await screen.findByText(LINE);
      expect(line.closest('a')).toHaveAttribute('href', '/auth');
      expect(line.textContent).toBe('Sign in to see entries waiting to be saved'); // no number, no account
      expect(screen.queryByText('Private to A')).not.toBeInTheDocument();
      expect(screen.queryByText(BADGE)).not.toBeInTheDocument();

      save = storeRow;
      signInAs('a');
      rerender(<Home />);
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();
      await waitFor(() => expect(rows).toHaveLength(1));
    });

    it('the line looks the same for several entries of several accounts, and goes with the last backup', async () => {
      let confirm!: () => void;
      save = body => new Promise(resolve => (confirm = () => resolve(storeRow(body))));
      const { rerender } = render(<Home />);
      await submit('Still sending');
      localEntryOutbox.put('b', waitingEntry(ID, 'Private to B'));
      signOut();
      rerender(<Home />);
      expect((await screen.findByText(LINE)).textContent).toBe('Sign in to see entries waiting to be saved');

      localEntryOutbox.remove('b', ID);
      await act(async () => confirm()); // the request sent before the sign-out still succeeds
      expect(backups()).toEqual([]);
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    });

    it('nothing is shown while the session is loading, without backups, or for unreadable ones alone', async () => {
      localStorage.setItem(`${OUTBOX_PREFIX}a:${ID}`, 'not json');
      signOut();
      const guest = render(<Home />);
      await field();
      await settle();
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();
      guest.unmount();

      localEntryOutbox.put('a', waitingEntry(ID2, 'Private to A'));
      (useSession as jest.Mock).mockReturnValue({ data: null, status: 'loading' });
      render(<Home />);
      await settle();
      expect(screen.queryByText(LINE)).not.toBeInTheDocument();
    });

    it('a guest still saves to the browser while entries wait for a sign-in', async () => {
      localEntryOutbox.put('a', waitingEntry(ID, 'Private to A'));
      signOut();
      render(<Home />);
      await submit('Guest thought');
      expect(await screen.findByText('Guest thought')).toBeInTheDocument();
      expect(screen.getByText(LINE)).toBeInTheDocument();
      expect(sent).toEqual([]);
      expect(backups()).toHaveLength(1);
    });
  });

  describe('An answer that is too long stays in the field with a message', () => {
    const LIMIT = 20_000;
    const draft = (answers: object) => localStorage.setItem('jourin_current_draft', JSON.stringify(answers));
    const expectNothingHappened = async () => {
      await settle();
      expect(sent).toEqual([]);
      expect(backups()).toEqual([]);
      expect(streakPosts).toBe(0);
      expect(aiCalls).toEqual([]);
      expect(screen.queryByRole('button', { name: 'Show prompt' })).not.toBeInTheDocument();
    };

    it('An answer that is too long stays in the field with a message', async () => {
      const name = /^generate post$/i;
      const long = 'x'.repeat(LIMIT + 1);
      render(<Home />);
      await write(long);
      fireEvent.click(screen.getByRole('button', { name }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Your answer to "What went well today?" is too long. The limit is 20,000 characters.'
      );
      expect(await field()).toHaveValue(long);
      await expectNothingHappened();

      await write('x'.repeat(LIMIT)); // exactly the limit is fine
      fireEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(rows).toHaveLength(1));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it.each([
      ['Time Journaling', { timeJournaling: 'x'.repeat(LIMIT + 1) }, 'Time Journaling'],
      ['an extra question', { whatWentWell: 'ok', customField_1: 'x'.repeat(LIMIT + 1) }, 'Exercise?'],
      ['a renamed question', { whatILearned: 'x'.repeat(LIMIT + 1) }, 'Lessons'],
    ])('names the question: %s', async (_case, answers, title) => {
      questions = {
        customTitles: { whatILearned: 'Lessons', customField_1_title: 'Exercise?' },
        additionalFields: ['customField_1'],
      };
      draft(answers);
      render(<Home />);
      await field();
      fireEvent.click(promptButton());
      expect(await screen.findByRole('alert')).toHaveTextContent(`Your answer to "${title}" is too long.`);
      await expectNothingHappened();
    });

    it('a guest can still save a long answer', async () => {
      (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
      render(<Home />);
      await submit('x'.repeat(LIMIT + 1));
      await waitFor(async () => expect(await field()).toHaveValue(''));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('guests save as before, without a backup', async () => {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    const setItem = jest.spyOn(localStorage, 'setItem');
    render(<Home />);
    await submit('Guest thought');
    await waitFor(async () => expect(await field()).toHaveValue(''));
    expect(setItem.mock.calls.some(([key]) => key.startsWith(OUTBOX_PREFIX))).toBe(false);
    expect(sent).toEqual([]);
    expect(JSON.parse(localStorage.getItem('jourin_past_entries')!)[0].whatWentWell).toBe('Guest thought');
  });
});
