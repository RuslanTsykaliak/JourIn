import { renderHook, act, waitFor } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { useJournal } from '@/modules/reflection/ui/useJournal';
import type { JournalEntryWithTimestamp } from '@/app/types';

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
});
