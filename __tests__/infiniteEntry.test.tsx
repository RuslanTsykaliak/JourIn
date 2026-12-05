// __tests__/infiniteEntry.test.tsx
// Page-level tests for saving an entry (guest user, browser storage).
import React from 'react';
import { render, screen, fireEvent, waitFor } from './test-utils';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';
import * as generatePromptText from '../app/utils/generatePromptText';
import { localJournalRepository } from '@/modules/reflection/adapters/localJournalRepository';
import { SaveEntryError } from '@/modules/reflection/ports/JournalRepository';
import { useSession } from 'next-auth/react';

jest.mock('../app/lib/fireUp');
jest.mock('../app/utils/generatePromptText');

jest.mock('next-auth/react', () => ({
  ...jest.requireActual('next-auth/react'),
  useSession: jest.fn(() => ({ data: null, status: 'unauthenticated' })),
}));

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
}));

const PLACEHOLDER = 'Reflect on your achievements and positive experiences...';

describe('Saving a journal entry', () => {
  let saveSpy: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    saveSpy = jest.spyOn(localJournalRepository, 'save');
    (fireUp.getStreakData as jest.Mock).mockReturnValue({ currentStreak: 0, lastPostDate: null });
    (fireUp.updateStreak as jest.Mock).mockImplementation(() => Promise.resolve());
    (generatePromptText.generatePromptText as jest.Mock).mockReturnValue('dummy prompt');
  });

  afterEach(() => {
    saveSpy.mockRestore();
  });

  test('should not create endless entries when "Generate Post Prompt" is clicked', async () => {
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Test entry' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Post Prompt/i }));

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });

  test('a saved entry clears the draft and appears in the history', async () => {
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Shipped the fix' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Post Prompt/i }));

    await waitFor(() => expect(textarea).toHaveValue(''));
    expect(screen.getByText('Shipped the fix')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('jourin_past_entries') as string)[0].whatWentWell).toBe('Shipped the fix');

    // The keystroke's debounced draft save (500 ms) was still pending at submit; it must not bring the text back.
    await new Promise(resolve => setTimeout(resolve, 700));
    expect(JSON.parse(localStorage.getItem('jourin_current_draft') as string).whatWentWell).toBe('');
  });

  test('an entry that fails to save stays on screen with an error', async () => {
    saveSpy.mockRejectedValue(new SaveEntryError('Browser storage is full'));
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Do not lose me' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Post Prompt/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/not saved \(Browser storage is full\)/);
    expect(textarea).toHaveValue('Do not lose me');
    expect(screen.queryByText('dummy prompt')).not.toBeInTheDocument();
    expect(fireUp.updateStreak).not.toHaveBeenCalled();
  });

  test('a saved entry is not reported as unsaved when the streak update fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (fireUp.updateStreak as jest.Mock).mockRejectedValue(new Error('corrupt streak data'));
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Saved anyway' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Post Prompt/i }));

    await waitFor(() => expect(textarea).toHaveValue(''));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });

  test('a signed-in entry that fails to save does not move the streak', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'u1' } }, status: 'authenticated' });
    const fetchMock = jest.fn((url: string, options?: RequestInit) => {
      if (url === '/api/journal' && options?.method === 'POST') {
        return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: 'Could not save the entry' }) });
      }
      if (url === '/api/journal') return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
      if (url === '/api/custom-titles') return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      if (url === '/api/streak') return Promise.resolve({ ok: true, json: () => Promise.resolve({ streak: 3 }) });
      return Promise.reject(new Error(`Unhandled fetch for ${url}`));
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<Home />);
    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Signed-in entry' } });
    fireEvent.click(screen.getByRole('button', { name: /Generate Post Prompt/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/not saved \(Could not save the entry\)/);
    expect(textarea).toHaveValue('Signed-in entry');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/streak', expect.objectContaining({ method: 'POST' }));
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
  });
});
