// US062: the user comes back to the jourIn tab. The real session provider runs here, with a fake server and a fake
// visibility change: a mocked `useSession` would hide what a failed sign-in check does.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ClientProviders from '../app/components/ClientProviders';
import Home from '../app/page';
import { SessionCheck } from '@/modules/identity/ui/SessionCheck';
import { questionsFromLegacy, type Question } from '@/modules/reflection/domain/question';
import { answerField } from './test-utils';

jest.mock('next/navigation', () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));

const OWN = 'customField_1';
const POST = 'The post jourIn AI wrote.';
type SessionReply = 'ok' | 'network error' | '500' | 'HTML' | 'null' | 'something else';
let cookieUser: string | null;
let sessionReply: SessionReply;
let stored: Record<string, Question[]>;
let writing: { signal?: AbortSignal | null; finish: () => void } | null;
let holdPost: boolean;
const fetchMock = jest.fn();
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => copy(body) });
const sessionChecks = () => fetchMock.mock.calls.filter(([url]) => url === '/api/auth/session').length;
const puts = () => fetchMock.mock.calls.filter(([url, options]) => url === '/api/questions' && options?.method === 'PUT').map(([, options]) => JSON.parse(options.body));

async function answer(url: string, options?: RequestInit) {
  if (url === '/api/auth/session') {
    if (sessionReply === 'network error') throw new TypeError('Failed to fetch');
    if (sessionReply === '500') return reply({}, 500); // {} means signed out only with a good status
    if (sessionReply === 'HTML') return { ok: true, status: 200, json: async () => JSON.parse('<html>') };
    if (sessionReply === 'null') return reply(null);
    if (sessionReply === 'something else') return reply({ message: 'Try again later' });
    return reply(cookieUser ? { user: { id: cookieUser }, expires: '2099-01-01T00:00:00.000Z' } : {});
  }
  if (url === '/api/questions') {
    if (options?.method !== 'PUT') return reply({ questions: stored[cookieUser!], focuses: [] });
    const body = JSON.parse(options.body as string);
    if (body.expectedUserId !== cookieUser) return reply({ code: 'wrong-account' }, 403);
    stored[cookieUser!] = body.questions;
    return reply({ questions: body.questions, focuses: [] });
  }
  if (url === '/api/journal') {
    if (options?.method !== 'POST') return reply([]);
    const entry = JSON.parse(options.body as string);
    return reply({ ...entry, createdAt: new Date(entry.timestamp).toISOString() }, 201);
  }
  if (url === '/api/generate/db') {
    if (holdPost) await new Promise<void>(resolve => (writing = { signal: options?.signal, finish: resolve }));
    return reply({ post: POST });
  }
  return reply({ streak: 1 });
}

const wait = (ms: number) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
/** The user goes to another tab and comes back. */
async function comeBack() {
  for (const state of ['hidden', 'visible']) {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await wait(1100); // the session library compares whole seconds
  }
}
const type = (id: string, value: string) => fireEvent.change(answerField(id), { target: { value } });
async function openSignedIn() {
  render(<ClientProviders><Home /></ClientProviders>);
  await waitFor(() => expect(answerField(OWN)).toBeInTheDocument());
}
async function generate() {
  type('whatWentWell', 'Shipped the login page');
  fireEvent.click(screen.getByRole('button', { name: 'Generate Post' }));
  await waitFor(() => expect(answerField('whatWentWell')).toHaveValue(''));
}

beforeEach(() => {
  localStorage.clear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  cookieUser = 'user-a';
  sessionReply = 'ok';
  writing = null;
  holdPost = false;
  stored = {
    'user-a': questionsFromLegacy({ customField_1_title: 'Did I help a colleague?' }, [OWN]),
    'user-b': questionsFromLegacy({ whatWentWell: 'Wins of B' }, null),
  };
  fetchMock.mockReset().mockImplementation(answer);
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(async () => {
  cleanup();
  await wait(600);
  Reflect.deleteProperty(document, 'visibilityState');
  jest.restoreAllMocks();
});

it('The post and typed text stay when the user comes back to the tab', async () => {
  await openSignedIn();
  await generate();
  expect(await screen.findByText(POST)).toBeInTheDocument();
  type(OWN, 'I reviewed a pull request');
  const checks = sessionChecks();
  await comeBack();
  expect(sessionChecks()).toBe(checks + 1);
  expect(screen.getByText(POST)).toBeInTheDocument();
  expect(answerField(OWN)).toHaveValue('I reviewed a pull request');
});

it.each<SessionReply>(['network error', '500', 'HTML', 'null', 'something else'])('A failed sign-in check changes nothing on the page (%s)', async failure => {
  await openSignedIn();
  await generate();
  await screen.findByText(POST);
  type(OWN, 'I reviewed');
  sessionReply = failure;
  await comeBack();
  expect(screen.getByText(POST)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Logout' })).toBeInTheDocument();
  expect(answerField(OWN)).toHaveValue('I reviewed');
  type(OWN, 'I reviewed a pull request');
  await wait(600);
  expect(JSON.parse(localStorage.getItem('jourin_current_draft')!)[OWN]).toBe('I reviewed a pull request');
});

it('A post being written goes on after a failed sign-in check', async () => {
  holdPost = true;
  await openSignedIn();
  await generate();
  await waitFor(() => expect(writing).not.toBeNull());
  sessionReply = 'network error';
  await comeBack();
  expect(writing!.signal?.aborted).toBe(false);
  await act(async () => writing!.finish());
  expect(await screen.findByText(POST)).toBeInTheDocument();
});

it('Nothing is saved to the wrong account after a switch in another tab', async () => {
  await openSignedIn();
  const before = copy(stored);
  cookieUser = 'user-b'; // both windows are visible, so this tab does not check
  fireEvent.click(screen.getByRole('button', { name: 'Add question below "Did I help a colleague?"' }));
  await waitFor(() => expect(puts()).toHaveLength(1), { timeout: 3000 });
  await wait(100);
  expect(puts()[0].expectedUserId).toBe('user-a');
  expect(stored).toEqual(before);
});

it('a sign-out in another tab still removes the post', async () => {
  await openSignedIn();
  await generate();
  await screen.findByText(POST);
  cookieUser = null;
  const message = JSON.stringify({ event: 'session', data: { trigger: 'signout' }, timestamp: 1 });
  await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: 'nextauth.message', newValue: message })));
  await waitFor(() => expect(screen.queryByText(POST)).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Login or Register' })).toBeInTheDocument();
});

describe('SessionCheck', () => {
  const reload = jest.fn();
  async function openAs(user: string | null) {
    cookieUser = user;
    render(<ClientProviders><SessionCheck reload={reload} /></ClientProviders>);
    await wait(50);
    fetchMock.mockClear();
  }
  beforeEach(() => reload.mockReset());

  it.each<[string, string | null]>([['the user signed out', null], ['another account signed in', 'user-b']])('starts the page again when %s', async (_case, user) => {
    await openAs('user-a');
    cookieUser = user;
    await comeBack();
    expect(reload).toHaveBeenCalled();
    // The new page starts from the new answer, so it doesn't reload again.
    cleanup();
    reload.mockReset();
    await openAs(user);
    await comeBack();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each<SessionReply>(['ok', 'network error', '500', 'HTML', 'null', 'something else'])('leaves the page alone after the answer %s for the same user', async answer => {
    await openAs('user-a');
    sessionReply = answer;
    await comeBack();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/session', { cache: 'no-store' });
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not check for a guest', async () => {
    await openAs(null);
    cookieUser = 'user-a';
    await comeBack();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
