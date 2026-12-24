// US042: unreadable guest history is kept, never deleted (page level, guest, browser storage).
import React from 'react';
import { render, screen, fireEvent, waitFor, withoutTemplates } from './test-utils';
import Home from '../app/page';
import * as fireUp from '../app/lib/fireUp';
import * as generatePromptText from '../app/utils/generatePromptText';
import {
  localJournalRepository,
  LOCAL_ENTRIES_KEY,
  UNREADABLE_BACKUP_PREFIX,
} from '@/modules/reflection/adapters/localJournalRepository';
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
const MESSAGE = 'Some of your past entries could not be read. They are kept safe in this browser.';
const BROKEN = '[{"timestamp": 1, "whatWentWell": "half-written';

/** All keys, enumerated the way the browser's Storage API allows. */
const storageKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) as string);
const storedValues = () => storageKeys().map(key => localStorage.getItem(key));
const backupKeys = () => storageKeys().filter(key => key.startsWith(UNREADABLE_BACKUP_PREFIX));

describe('Unreadable guest history', () => {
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

  afterEach(() => saveSpy.mockRestore());

  test('Unreadable guest history is kept, not deleted', async () => {
    localStorage.setItem(LOCAL_ENTRIES_KEY, BROKEN);

    render(<Home />);

    expect(await screen.findByText(MESSAGE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /copy text/i })).not.toBeInTheDocument();
    expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBe(BROKEN);
  });

  test('Saving after unreadable history never overwrites it', async () => {
    localStorage.setItem(LOCAL_ENTRIES_KEY, BROKEN);
    render(<Home />);

    const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
    fireEvent.change(textarea, { target: { value: 'A fresh start' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    await waitFor(() => expect(textarea).toHaveValue(''));
    expect(screen.getByText('A fresh start')).toBeInTheDocument();
    expect(storedValues()).toContain(BROKEN);
    expect(backupKeys().map(key => localStorage.getItem(key))).toEqual([BROKEN]);
  });

  test('The save fails when unreadable history cannot be backed up', async () => {
    localStorage.setItem(LOCAL_ENTRIES_KEY, '{}');
    const realSetItem = localStorage.setItem.bind(localStorage);
    const setItemSpy = jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      // The backup is the write that no longer fits.
      if (key.startsWith(UNREADABLE_BACKUP_PREFIX)) throw new Error('QuotaExceededError');
      realSetItem(key, value);
    });
    try {
      render(<Home />);

      const textarea = await screen.findByPlaceholderText(PLACEHOLDER);
      fireEvent.change(textarea, { target: { value: 'Do not lose me' } });
      fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

      expect(await screen.findByText(/not saved \(Browser storage is full\)/)).toBeInTheDocument();
      await expect(saveSpy.mock.results[0].value).rejects.toBeInstanceOf(SaveEntryError);
      expect(textarea).toHaveValue('Do not lose me');
      expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBe('{}');
      expect(backupKeys()).toEqual([]);
    } finally {
      setItemSpy.mockRestore();
    }
    expect(fireUp.updateStreak).not.toHaveBeenCalled();
  });
});
