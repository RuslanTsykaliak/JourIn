'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import type { JournalEntryWithTimestamp } from '@/app/types';
import type { JournalRepository } from '../ports/JournalRepository';
import { localJournalRepository } from '../adapters/localJournalRepository';
import { httpJournalRepository } from '../adapters/httpJournalRepository';
import { submitEntry as submitEntryUseCase, type SubmitEntryResult } from '../application/submitEntry';

export const UNREADABLE_HISTORY_MESSAGE =
  'Some of your past entries could not be read. They are kept safe in this browser.';

/** The user's journal: guests use the browser, signed-in users the server. Only one source is ever queried. */
export function useJournal() {
  const { status } = useSession();
  const repository: JournalRepository | null = useMemo(() => {
    if (status === 'authenticated') return httpJournalRepository;
    if (status === 'unauthenticated') return localJournalRepository;
    return null; // session still loading
  }, [status]);

  const [entries, setEntries] = useState<JournalEntryWithTimestamp[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bumped by reload() to read the history again (e.g. after an upload).
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!repository) return;
    // A different source (guest vs account): never show one's entries under the other.
    setEntries([]);
    setLoadError(null);
    let cancelled = false;
    repository
      .list()
      .then(async list => {
        const unreadable = (await repository.hasUnreadableHistory?.()) ?? false;
        if (cancelled) return;
        if (unreadable) setLoadError(UNREADABLE_HISTORY_MESSAGE);
        // Keep entries saved while the list was loading (they may not be in it yet).
        setEntries(savedMeanwhile => [
          ...savedMeanwhile.filter(added => !list.some(stored => stored.timestamp === added.timestamp)),
          ...list,
        ]);
      })
      .catch(error => {
        console.error('Failed to load journal entries:', error);
        if (!cancelled) setLoadError('Your past entries could not be loaded. Reload the page to try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [repository, reloadCount]);

  const reload = useCallback(() => setReloadCount(count => count + 1), []);

  const submitEntry = useCallback(
    async (entry: JournalEntryWithTimestamp): Promise<SubmitEntryResult> => {
      if (!repository) {
        return { ok: false, error: 'Still loading your account' };
      }
      const result = await submitEntryUseCase(repository, entry);
      if (result.ok) {
        setEntries(previous => [result.entry, ...previous]);
      }
      return result;
    },
    [repository]
  );

  return { entries, loadError, submitEntry, reload };
}
