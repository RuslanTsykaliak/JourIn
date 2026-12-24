// __tests__/infiniteEntry.test.tsx
// Page-level tests for saving an entry (guest user, browser storage).
import React from 'react';
import { render, screen, fireEvent, waitFor, withoutTemplates } from './test-utils';
import { questionsReply } from './test-utils';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';
import * as generatePromptText from '../app/utils/generatePromptText';
import { localJournalRepository, LOCAL_ENTRIES_KEY } from '@/modules/reflection/adapters/localJournalRepository';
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
    withoutTemplates();
    jest.clearAllMocks();
    saveSpy = jest.spyOn(localJournalRepository, 'save');
    (fireUp.getStreakData as jest.Mock).mockReturnValue({ currentStreak: 0, lastPostDate: null });
    (fireUp.updateStreak as jest.Mock).mockImplementation(() => Promise.resolve());
    (generatePromptText.generatePromptText as jest.Mock).mockReturnValue('dummy prompt');
  });

  afterEach(() => {
    saveSpy.mockRestore();
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
  });

  test('should not create endless entries when "Generate Post" is clicked', async () => {
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Test entry' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    await new Promise(resolve => setTimeout(resolve, 1000));
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });

  test('a saved entry clears the draft and appears in the history', async () => {
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Shipped the fix' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    await waitFor(() => expect(textarea).toHaveValue(''));
    expect(screen.getByText('Shipped the fix')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('jourin_past_entries') as string)[0].whatWentWell).toBe('Shipped the fix');

    // The keystroke's debounced draft save (500 ms) was still pending at submit; it must not bring the text back.
    await new Promise(resolve => setTimeout(resolve, 700));
    expect(JSON.parse(localStorage.getItem('jourin_current_draft') as string).whatWentWell).toBe('');
  });

  test('a full browser storage keeps the entry on screen', async () => {
    const history = JSON.stringify([{ timestamp: 1, whatWentWell: 'Older entry', whatILearned: '', whatWouldDoDifferently: '', nextStep: '' }]);
    localStorage.setItem(LOCAL_ENTRIES_KEY, history);
    const realSetItem = localStorage.setItem;
    const setItemSpy = jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === LOCAL_ENTRIES_KEY) throw new Error('QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      render(<Home />);

      const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
      fireEvent.change(textarea, { target: { value: 'Do not lose me' } });
      fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/not saved \(Browser storage is full\)/);
      expect(textarea).toHaveValue('Do not lose me');
      expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBe(history);
    } finally {
      setItemSpy.mockRestore();
    }
    expect(screen.queryByText('dummy prompt')).not.toBeInTheDocument();
    expect(fireUp.updateStreak).not.toHaveBeenCalled();
  });

  test('a saved entry is not reported as unsaved when the streak update fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (fireUp.updateStreak as jest.Mock).mockRejectedValue(new Error('corrupt streak data'));
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Saved anyway' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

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
      if (url === '/api/questions') return Promise.resolve({ ok: true, json: () => Promise.resolve(questionsReply()) });
      if (url === '/api/streak') return Promise.resolve({ ok: true, json: () => Promise.resolve({ streak: 3 }) });
      return Promise.reject(new Error(`Unhandled fetch for ${url}`));
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<Home />);
    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'Signed-in entry' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    // Backed up in this browser, so the text moved from the field to Your Journey (US048).
    expect(await screen.findByText('Not saved to database yet')).toBeInTheDocument();
    expect(screen.getByText('Signed-in entry')).toBeInTheDocument();
    expect(textarea).toHaveValue('');
    expect(fetchMock).not.toHaveBeenCalledWith('/api/streak', expect.objectContaining({ method: 'POST' }));
  });
});
