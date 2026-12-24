// Generate Post (guest invite, AI failure message) and the user goal around a save.
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import PromptInputSection from '../app/components/promptInputSection';
import { questionsReply, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
}));

const ANSWER_PLACEHOLDER = 'Reflect on your achievements and positive experiences...';
const GOAL_PLACEHOLDER = "What's your goal? (e.g., 'Find a full-stack position', 'Build a following for my tech blog')";

const signedIn = () =>
  (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'u1' } }, status: 'authenticated' });

function serverFetch(generate: () => Promise<unknown>) {
  return jest.fn((url: string) => {
    if (url === '/api/questions') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(questionsReply({ customTitles: null, additionalFields: [] })) });
    }
    if (url === '/api/generate/db') return generate();
    return Promise.reject(new Error(`Unhandled fetch for ${url}`));
  });
}

describe('Generate Post and the user goal', () => {
  let onPromptGenerated: jest.Mock;
  const realFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    onPromptGenerated = jest.fn().mockResolvedValue({ ok: true, entry: {} });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    global.fetch = realFetch;
    jest.restoreAllMocks();
  });

  it('Guests are invited to log in for Generate Post', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    const invite = await screen.findByRole('link', { name: 'Sign in to get your post written here' });
    expect(invite).toHaveAttribute('href', '/auth');
    expect(screen.queryByRole('button', { name: 'Log in to Generate a Post' })).not.toBeInTheDocument();
  });

  it('The AI fails after the entry was saved', async () => {
    signedIn();
    global.fetch = serverFetch(() =>
      Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: 'Failed to generate post' }) })
    ) as unknown as typeof fetch;
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    fireEvent.change(await screen.findByPlaceholderText(ANSWER_PLACEHOLDER), { target: { value: 'Shipped the fix' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    expect(await screen.findByText("We couldn't write your post.")).toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: 'Try again to write your post' })).toBeInTheDocument();
    expect(onPromptGenerated).toHaveBeenCalledTimes(1);
  });

  it('The goal stays after an entry is saved', async () => {
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    const answer = await screen.findByPlaceholderText(ANSWER_PLACEHOLDER);
    const goal = screen.getByPlaceholderText(GOAL_PLACEHOLDER);
    fireEvent.change(goal, { target: { value: 'Find a full-stack position' } });
    fireEvent.change(answer, { target: { value: 'Shipped the fix' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    await waitFor(() => expect(answer).toHaveValue(''));
    expect(goal).toHaveValue('Find a full-stack position');
    expect(onPromptGenerated.mock.calls[0][1].userGoal).toBe('Find a full-stack position');
  });

  it('The goal is sent with Generate Post', async () => {
    signedIn();
    const fetchMock = serverFetch(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ post: 'A post' }) }));
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    fireEvent.change(await screen.findByPlaceholderText(GOAL_PLACEHOLDER), { target: { value: 'Find a full-stack position' } });
    fireEvent.change(screen.getByPlaceholderText(ANSWER_PLACEHOLDER), { target: { value: 'Shipped the fix' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/generate/db', expect.anything()));
    const call = fetchMock.mock.calls.find(([url]) => url === '/api/generate/db') as unknown as [string, RequestInit];
    expect(JSON.parse(call[1].body as string).entry.userGoal).toBe('Find a full-stack position');
  });
});
