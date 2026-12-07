import {
  localJournalRepository,
  LOCAL_ENTRIES_KEY,
  UNREADABLE_BACKUP_PREFIX,
} from '@/modules/reflection/adapters/localJournalRepository';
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

/** All keys, enumerated the way the browser's Storage API allows. */
const storageKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) as string);

describe('localJournalRepository', () => {
  beforeEach(() => localStorage.clear());

  it('saves new entries first', async () => {
    await localJournalRepository.save(entry('old', 1));
    await localJournalRepository.save(entry('new', 2));
    expect((await localJournalRepository.list()).map(e => e.whatWentWell)).toEqual(['new', 'old']);
  });

  describe('unreadable history (US042)', () => {
    const backups = () =>
      storageKeys()
        .filter(key => key.startsWith(UNREADABLE_BACKUP_PREFIX))
        .sort()
        .map(key => localStorage.getItem(key));

    it.each([['bad JSON', 'not json'], ['an object', '{}'], ['JSON null', 'null'], ['a string', '"x"']])(
      'list() returns no entries for %s and leaves storage untouched',
      async (_label, raw) => {
        localStorage.setItem(LOCAL_ENTRIES_KEY, raw);
        expect(await localJournalRepository.list()).toEqual([]);
        expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBe(raw);
        expect(backups()).toEqual([]);
        expect(await localJournalRepository.hasUnreadableHistory!()).toBe(true);
      }
    );

    it('an empty or missing history is not unreadable', async () => {
      expect(await localJournalRepository.hasUnreadableHistory!()).toBe(false);
      localStorage.setItem(LOCAL_ENTRIES_KEY, '');
      expect(await localJournalRepository.list()).toEqual([]);
      expect(await localJournalRepository.hasUnreadableHistory!()).toBe(false);
    });

    it('save() backs the unreadable text up first, then starts a new list', async () => {
      localStorage.setItem(LOCAL_ENTRIES_KEY, 'not json');

      await localJournalRepository.save(entry('new', 2));

      expect(backups()).toEqual(['not json']);
      expect((await localJournalRepository.list()).map(e => e.whatWentWell)).toEqual(['new']);
      expect(await localJournalRepository.hasUnreadableHistory!()).toBe(true); // a backup still exists
    });

    it('a second unreadable event gets a new backup key; the first is never overwritten', async () => {
      const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
      localStorage.setItem(LOCAL_ENTRIES_KEY, 'first broken');
      await localJournalRepository.save(entry('a', 1));
      localStorage.setItem(LOCAL_ENTRIES_KEY, 'second broken');
      await localJournalRepository.save(entry('b', 2)); // same Date.now(): must not reuse the key
      now.mockRestore();

      expect(localStorage.getItem(`${UNREADABLE_BACKUP_PREFIX}1000`)).toBe('first broken');
      expect(backups()).toHaveLength(2);
      expect(backups()).toContain('second broken');
    });

    it('identical unreadable text is backed up only once', async () => {
      localStorage.setItem(LOCAL_ENTRIES_KEY, 'broken');
      await localJournalRepository.save(entry('a', 1));
      localStorage.setItem(LOCAL_ENTRIES_KEY, 'broken');
      await localJournalRepository.save(entry('b', 2));

      expect(backups()).toEqual(['broken']);
    });

    it('fails with SaveEntryError and changes nothing when the backup cannot be written', async () => {
      localStorage.setItem(LOCAL_ENTRIES_KEY, '{}');
      const realSetItem = localStorage.setItem.bind(localStorage);
      const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
        if (key.startsWith(UNREADABLE_BACKUP_PREFIX)) throw new Error('QuotaExceededError');
        realSetItem(key, value);
      });
      try {
        await expect(localJournalRepository.save(entry('x'))).rejects.toBeInstanceOf(SaveEntryError);
      } finally {
        setItem.mockRestore();
      }
      expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBe('{}');
      expect(backups()).toEqual([]);
    });

    it('keeps the backup when the main write fails after it', async () => {
      localStorage.setItem(LOCAL_ENTRIES_KEY, 'broken');
      const realSetItem = localStorage.setItem.bind(localStorage);
      const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
        if (key === LOCAL_ENTRIES_KEY) throw new Error('QuotaExceededError');
        realSetItem(key, value);
      });
      try {
        await expect(localJournalRepository.save(entry('x'))).rejects.toBeInstanceOf(SaveEntryError);
      } finally {
        setItem.mockRestore();
      }
      expect(backups()).toEqual(['broken']);
      expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBe('broken');
    });

    it('list() hides non-object items, and save() keeps them', async () => {
      localStorage.setItem(LOCAL_ENTRIES_KEY, JSON.stringify([entry('old', 1), 'junk', null, 7]));

      expect((await localJournalRepository.list()).map(e => e.whatWentWell)).toEqual(['old']);
      await localJournalRepository.save(entry('new', 2));

      const stored = JSON.parse(localStorage.getItem(LOCAL_ENTRIES_KEY)!);
      expect(stored.slice(1)).toEqual([entry('old', 1), 'junk', null, 7]);
      expect(stored[0].whatWentWell).toBe('new');
    });
  });

  it('rejects with SaveEntryError when the browser storage is full', async () => {
    await localJournalRepository.save(entry('existing', 1));
    const before = localStorage.getItem(LOCAL_ENTRIES_KEY);
    const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      await expect(localJournalRepository.save(entry('x'))).rejects.toBeInstanceOf(SaveEntryError);
    } finally {
      setItem.mockRestore();
    }
    expect(localStorage.getItem(LOCAL_ENTRIES_KEY)).toBe(before);
  });

  it('a guest with 100 entries keeps all of them after saving another', async () => {
    const hundred = Array.from({ length: 100 }, (_, i) => entry(`entry ${100 - i}`, 100 - i)); // newest first
    localStorage.setItem(LOCAL_ENTRIES_KEY, JSON.stringify(hundred));

    await localJournalRepository.save(entry('entry 101', 101));

    const history = await localJournalRepository.list();
    expect(history).toHaveLength(101);
    expect(history[0].whatWentWell).toBe('entry 101');
    expect(history[100].whatWentWell).toBe('entry 1'); // the oldest entry is still there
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
