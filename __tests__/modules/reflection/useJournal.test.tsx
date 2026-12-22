import { renderHook, act, waitFor } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { useJournal } from '@/modules/reflection/ui/useJournal';
import type { JournalEntryWithTimestamp } from '@/app/types';
import { localEntryOutbox } from '@/modules/reflection/adapters/localEntryOutbox';

jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));

const entry = (text: string, timestamp: number): JournalEntryWithTimestamp => ({
  timestamp,
  whatWentWell: text,
  whatILearned: '',
  whatWouldDoDifferently: '',
  nextStep: '',
});
const serverEntry = (text: string, iso: string) => ({ whatWentWell: text, createdAt: iso });
const as = (status: string) => (useSession as jest.Mock).mockReturnValue({ data: status === 'authenticated' ? {} : null, status });

describe('useJournal', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('never shows guest entries under the account after signing in', async () => {
    localStorage.setItem('jourin_past_entries', JSON.stringify([entry('guest entry', 1)]));
    as('unauthenticated');
    const { result, rerender } = renderHook(() => useJournal());
    await waitFor(() => expect(result.current.entries.map(e => e.whatWentWell)).toEqual(['guest entry']));

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([serverEntry('account entry', '2026-12-01T10:00:00.000Z')]),
    });
    as('authenticated');
    rerender();

    await waitFor(() => expect(result.current.entries.map(e => e.whatWentWell)).toEqual(['account entry']));
  });

  it('reload() reads the history again, e.g. after an upload', async () => {
    let serverEntries = [serverEntry('old', '2026-12-01T10:00:00.000Z')];
    global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(serverEntries) })) as unknown as typeof fetch;
    as('authenticated');
    const { result } = renderHook(() => useJournal());
    await waitFor(() => expect(result.current.entries.map(e => e.whatWentWell)).toEqual(['old']));

    serverEntries = [serverEntry('uploaded', '2026-12-02T10:00:00.000Z'), ...serverEntries];
    act(() => result.current.reload());

    await waitFor(() => expect(result.current.entries.map(e => e.whatWentWell)).toEqual(['uploaded', 'old']));
  });

  it('keeps an entry saved while the history is still loading', async () => {
    let finishList!: (value: unknown) => void;
    global.fetch = jest.fn((url: string, options?: RequestInit) => {
      if (options?.method === 'POST') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(serverEntry('new', '2026-12-04T12:00:00.000Z')) });
      }
      return new Promise(resolve => (finishList = resolve));
    }) as unknown as typeof fetch;
    as('authenticated');
    const { result } = renderHook(() => useJournal());

    await act(async () => {
      await result.current.submitEntry(entry('new', 0));
    });
    await act(async () => {
      finishList({ ok: true, json: () => Promise.resolve([serverEntry('old', '2026-12-01T10:00:00.000Z')]) });
    });

    await waitFor(() => expect(result.current.entries.map(e => e.whatWentWell)).toEqual(['new', 'old']));
  });

  it('reports when the history cannot be loaded', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) });
    as('authenticated');
    const { result } = renderHook(() => useJournal());

    await waitFor(() => expect(result.current.loadError).toMatch(/could not be loaded/));
  });

  describe('what the post needs to know about its entry (US051)', () => {
    type Reply = { ok: boolean; status: number; json: () => Promise<unknown> };
    const signInAs = (id: string) =>
      (useSession as jest.Mock).mockReturnValue({ data: { user: { id } }, status: 'authenticated' });
    const refuse: Reply = { ok: false, status: 400, json: async () => ({ error: 'Invalid request' }) };
    let answerSave: (body: JournalEntryWithTimestamp) => Promise<Reply> | Reply;
    const confirm = (body: JournalEntryWithTimestamp): Reply => ({
      ok: true,
      status: 201,
      json: async () => ({ ...body, createdAt: new Date(body.timestamp).toISOString() }),
    });

    beforeEach(() => {
      signInAs('a');
      answerSave = confirm;
      global.fetch = jest.fn(async (_url: string, options?: RequestInit) =>
        options?.method === 'POST'
          ? answerSave(JSON.parse(options.body as string))
          : { ok: true, status: 200, json: async () => [] }
      ) as unknown as typeof fetch;
    });

    it('onBackedUp gets the id the entry is saved under, while the save is still running', async () => {
      let finishSave!: () => void;
      answerSave = body => new Promise(resolve => (finishSave = () => resolve(confirm(body))));
      const { result } = renderHook(() => useJournal());
      const onBackedUp = jest.fn();
      let submitted!: ReturnType<typeof result.current.submitEntry>;

      await act(async () => {
        submitted = result.current.submitEntry(entry('new', Date.now()), onBackedUp);
      });
      expect(onBackedUp).toHaveBeenCalledTimes(1);
      const [id] = onBackedUp.mock.calls[0];
      expect(id).toMatch(/^[0-9a-f]{24}$/);
      expect(result.current.isWaiting(id)).toBe(true);

      await act(async () => {
        finishSave();
        expect(await submitted).toMatchObject({ ok: true, entry: { id } });
      });
      expect(result.current.isWaiting(id)).toBe(false);
    });

    it('an entry whose save failed keeps waiting until a later retry is confirmed', async () => {
      answerSave = () => ({ ok: false, status: 429, json: async () => ({ error: 'Too many requests' }) });
      const { result } = renderHook(() => useJournal());
      const onBackedUp = jest.fn();
      await act(async () => {
        await result.current.submitEntry(entry('new', Date.now()), onBackedUp);
      });
      const [id] = onBackedUp.mock.calls[0];
      expect(result.current.isWaiting(id)).toBe(true);

      answerSave = confirm;
      await act(async () => result.current.retry(id));
      await waitFor(() => expect(result.current.isWaiting(id)).toBe(false));
    });

    it('a waiting entry keeps its focus on retry', async () => {
      const sent: JournalEntryWithTimestamp[] = [];
      answerSave = body => {
        sent.push(body);
        return sent.length === 1 ? { ok: false, status: 503, json: async () => ({}) } : confirm(body);
      };
      const { result } = renderHook(() => useJournal());
      const onBackedUp = jest.fn();
      await act(async () => {
        await result.current.submitEntry({ ...entry('new', Date.now()), focus: 'Career Capital' }, onBackedUp);
      });

      await act(async () => result.current.retry(onBackedUp.mock.calls[0][0]));
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent.map(({ id, focus }) => [id, focus])).toEqual(Array(2).fill([onBackedUp.mock.calls[0][0], 'Career Capital']));
    });

    it('trying again from another focus, without a backup, keeps the id of the entry', async () => {
      const put = jest.spyOn(localEntryOutbox, 'put').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });
      const ids: unknown[] = [];
      answerSave = body => {
        ids.push(body.id);
        return { ok: false, status: 503, json: async () => ({}) };
      };
      const { result } = renderHook(() => useJournal());
      const text = entry('new', Date.now());
      for (const focus of ['Career Capital', 'Job search', undefined]) {
        await act(async () => {
          await result.current.submitEntry({ ...text, ...(focus && { focus }) });
        });
      }

      expect(ids.length).toBeGreaterThanOrEqual(3); // sendEntry may try each click more than once
      expect(new Set(ids).size).toBe(1);
      put.mockRestore();
    });

    it('a refused entry still counts as waiting', async () => {
      answerSave = () => refuse;
      const { result } = renderHook(() => useJournal());
      const onBackedUp = jest.fn();
      await act(async () => {
        await result.current.submitEntry(entry('new', Date.now()), onBackedUp);
      });
      expect(result.current.isWaiting(onBackedUp.mock.calls[0][0])).toBe(true);
    });

    it('a confirmed save retries the older waiting entries at once, without an online event', async () => {
      const sent: string[] = [];
      let down = true;
      answerSave = body => {
        sent.push(body.whatWentWell);
        return down ? { ok: false, status: 500, json: async () => ({ error: 'Database down' }) } : confirm(body);
      };
      const { result } = renderHook(() => useJournal());
      const older = jest.fn();
      await act(async () => {
        await result.current.submitEntry(entry('Older', Date.now() - 1000), older);
      });
      expect(sent).toEqual(['Older', 'Older']);

      down = false;
      await act(async () => {
        await result.current.submitEntry(entry('Newer', Date.now()), jest.fn());
      });
      await waitFor(() => expect(result.current.isWaiting(older.mock.calls[0][0])).toBe(false));
      expect(sent).toEqual(['Older', 'Older', 'Newer', 'Older']);
    });

    it('a confirmed save during a running retry round makes that round go once more', async () => {
      const OLDER = '6750a1b2c3d4e5f601234567';
      localEntryOutbox.put('a', { ...entry('Older', Date.now() - 1000), id: OLDER });
      const sent: string[] = [];
      const fail: Reply = { ok: false, status: 500, json: async () => ({ error: 'Database down' }) };
      let release!: () => void;
      let olderCalls = 0;
      answerSave = body => {
        sent.push(body.whatWentWell);
        if (body.whatWentWell !== 'Older') return confirm(body);
        olderCalls += 1;
        if (olderCalls === 1) return new Promise(resolve => (release = () => resolve(fail))); // the page-load round hangs
        return olderCalls === 2 ? fail : confirm(body);
      };
      const { result } = renderHook(() => useJournal());
      await waitFor(() => expect(sent).toEqual(['Older']));

      await act(async () => {
        await result.current.submitEntry(entry('Newer', Date.now()), jest.fn());
      });
      await act(async () => release());

      await waitFor(() => expect(result.current.isWaiting(OLDER)).toBe(false));
      expect(sent).toEqual(['Older', 'Newer', 'Older', 'Older']);
    });

    it('a failed save does not start a retry round', async () => {
      const sent: string[] = [];
      answerSave = body => {
        sent.push(body.whatWentWell);
        return { ok: false, status: 500, json: async () => ({}) };
      };
      const { result } = renderHook(() => useJournal());
      await act(async () => {
        await result.current.submitEntry(entry('Older', Date.now() - 1000), jest.fn());
      });
      await act(async () => {
        await result.current.submitEntry(entry('Newer', Date.now()), jest.fn());
      });
      await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
      expect(sent).toEqual(['Older', 'Older', 'Newer', 'Newer']);
    });

    it("another account's waiting entry never looks saved after switching accounts", async () => {
      answerSave = () => refuse;
      const { result, rerender } = renderHook(() => useJournal());
      const onBackedUp = jest.fn();
      await act(async () => {
        await result.current.submitEntry(entry('Private to A', Date.now()), onBackedUp);
      });

      signInAs('b');
      await act(async () => rerender());
      expect(result.current.entries).toEqual([]);
      expect(result.current.isWaiting(onBackedUp.mock.calls[0][0])).toBe(true);
    });
  });
});
