// Signed-in users: Reflection Question titles sync with the server (US016).
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import { questionsReply, savedQuestions, type LegacyQuestions, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

const saved = () => jest.fn().mockResolvedValue({ ok: true, entry: {} });
const titlePosts = (fetchMock: jest.Mock) =>
  fetchMock.mock.calls.filter(([url, options]) => url === '/api/questions' && options?.method === 'PUT');

type Reply = { ok: boolean; status?: number; json: () => Promise<unknown> };

/** `getResponse` answers in the old shape; the GET /api/questions reply carries the same questions. */
function serverReturns(getResponse: () => Promise<Reply>) {
  const fetchMock = jest.fn((url: string, options?: RequestInit) => {
    if (url === '/api/questions' && options?.method === 'PUT') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }
    if (url === '/api/questions') {
      return getResponse().then(reply =>
        reply.ok ? { ...reply, json: async () => questionsReply((await reply.json()) as LegacyQuestions) } : reply
      );
    }
    return Promise.reject(new Error(`Unhandled fetch for ${url}`));
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('Custom question titles for signed-in users', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    (useSession as jest.Mock).mockReturnValue({
      data: { user: { id: 'user-1', email: 'test@example.com' } },
      status: 'authenticated',
    });
  });

  it('loads titles from the server, not the browser', async () => {
    localStorage.setItem('jourin_custom_titles', JSON.stringify({ whatWentWell: 'Browser Title:' }));
    serverReturns(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            customTitles: { whatWentWell: 'Server Title:', customField_1_title: 'Exercise?' },
            additionalFields: ['customField_1'],
          }),
      })
    );

    render(<PromptInputSection onPromptGenerated={saved()} />);

    expect(await screen.findByText('Server Title:')).toBeInTheDocument();
    expect(screen.queryByText('Browser Title:')).not.toBeInTheDocument();
    expect(screen.getByText('Exercise?')).toBeInTheDocument();
  });

  it('saves an edited title to the server once', async () => {
    const fetchMock = serverReturns(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ customTitles: null }) }));
    render(<PromptInputSection onPromptGenerated={saved()} />);
    const user = userEvent.setup();

    await user.dblClick(await screen.findByText('What went well today?'));
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 600)); // let the initial save settle
    });
    fetchMock.mockClear();

    const input = screen.getByRole('textbox', { name: /edit what went well today?/i });
    await user.clear(input);
    await user.type(input, 'My Awesome Wins:');
    await user.tab();

    await waitFor(() => expect(titlePosts(fetchMock)).toHaveLength(1), { timeout: 2000 });
    expect(savedQuestions(titlePosts(fetchMock)[0][1].body).customTitles.whatWentWell).toBe('My Awesome Wins:');
    expect(localStorage.getItem('jourin_custom_titles')).toBeNull();
  });

  it.each([
    ['the server returns an error', () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) })],
    ['the network fails', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('never overwrites saved questions when %s while loading', async (_case, getResponse) => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = serverReturns(getResponse);
    render(<PromptInputSection onPromptGenerated={saved()} />);
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load your questions/i);

    // Even an edit must not be sent, or the defaults on screen would replace the real questions.
    await user.dblClick(await screen.findByText('What went well today?'));
    const input = screen.getByRole('textbox', { name: /edit what went well today?/i });
    await user.clear(input);
    await user.type(input, 'Edited');
    await user.tab();
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 700));
    });

    expect(titlePosts(fetchMock)).toHaveLength(0);
  });

  it('never sends guest or default questions while the server questions are still loading', async () => {
    // Session switches to signed-in in place (e.g. login in another tab) while the server is slow.
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    localStorage.setItem('jourin_custom_titles', JSON.stringify({ whatWentWell: 'Guest Title:' }));
    const fetchMock = serverReturns(() => new Promise(() => {})); // GET never resolves
    const { rerender } = render(<PromptInputSection onPromptGenerated={saved()} />);
    expect(await screen.findByText('Guest Title:')).toBeInTheDocument();

    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
    rerender(<PromptInputSection onPromptGenerated={saved()} />);
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 700));
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/questions');
    expect(titlePosts(fetchMock)).toHaveLength(0);
  });

  it.todo('imports guest-created questions at login without overwriting server questions (Sprint 3, decision 5)');
});
