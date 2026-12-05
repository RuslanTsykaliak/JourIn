import { localJournalRepository, LOCAL_ENTRIES_KEY } from '@/modules/reflection/adapters/localJournalRepository';
import { httpJournalRepository } from '@/modules/reflection/adapters/httpJournalRepository';
import { SaveEntryError } from '@/modules/reflection/ports/JournalRepository';
import { submitEntry } from '@/modules/reflection/application/submitEntry';
import type { JournalEntryWithTimestamp } from '@/app/types';

const entry = (text: string, timestamp = 1): JournalEntryWithTimestamp => ({
  timestamp,
  whatWentWell: text,
  whatILearned: '',
  whatWouldDoDifferently: '',
  nextStep: '',
});

describe('localJournalRepository', () => {
  beforeEach(() => localStorage.clear());

  it('saves new entries first', async () => {
    await localJournalRepository.save(entry('old', 1));
    await localJournalRepository.save(entry('new', 2));
    expect((await localJournalRepository.list()).map(e => e.whatWentWell)).toEqual(['new', 'old']);
  });

  it('treats malformed stored JSON as empty and removes it', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.setItem(LOCAL_ENTRIES_KEY, 'not json');
    expect(await localJournalRepository.list()).toEqual([]);
    expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBeNull();
  });

  it('rejects with SaveEntryError when the browser storage is full', async () => {
    const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    await expect(localJournalRepository.save(entry('x'))).rejects.toBeInstanceOf(SaveEntryError);
    setItem.mockRestore();
  });
});

describe('httpJournalRepository', () => {
  it('rejects with the server error message when the save fails', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: () => Promise.resolve({ error: 'Too many requests. Please try again later.' }),
    });
    await expect(httpJournalRepository.save(entry('x'))).rejects.toMatchObject({
      name: 'SaveEntryError',
      message: 'Too many requests. Please try again later.',
      status: 429,
    });
  });

  it('returns the stored entry with its server timestamp', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: () => Promise.resolve({ id: 'e1', whatWentWell: 'x', createdAt: '2026-12-04T12:00:00.000Z' }),
    });
    const saved = await httpJournalRepository.save(entry('x'));
    expect(saved.timestamp).toBe(Date.parse('2026-12-04T12:00:00.000Z'));
    expect(saved.customTitles).toEqual({});
  });
});

describe('submitEntry', () => {
  it('reports a failed save instead of throwing', async () => {
    const repository = { list: jest.fn(), save: jest.fn().mockRejectedValue(new SaveEntryError('Server error (500)')) };
    expect(await submitEntry(repository, entry('x'))).toEqual({ ok: false, error: 'Server error (500)' });
  });

  it('reports a network failure', async () => {
    const repository = { list: jest.fn(), save: jest.fn().mockRejectedValue(new TypeError('Failed to fetch')) };
    expect(await submitEntry(repository, entry('x'))).toEqual({ ok: false, error: 'Could not reach the server' });
  });
});
