// __tests__/infiniteEntry.test.tsx
// Page-level tests for saving an entry (guest user, browser storage).
import React from 'react';
import { render, screen, fireEvent, waitFor } from './test-utils';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';
import * as generatePromptText from '../app/utils/generatePromptText';
import { localJournalRepository } from '@/modules/reflection/adapters/localJournalRepository';
import { SaveEntryError } from '@/modules/reflection/ports/JournalRepository';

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
});
