'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from 'next-auth/react';
import type { JournalEntryWithTimestamp } from '@/app/types';
import type { JournalRepository } from '../ports/JournalRepository';
import { localJournalRepository } from '../adapters/localJournalRepository';
import { httpJournalRepository } from '../adapters/httpJournalRepository';
import { submitEntry as submitEntryUseCase, type SubmitEntryResult } from '../application/submitEntry';

/** The user's journal: guests use the browser, signed-in users the server. Only one source is ever queried. */
export function useJournal() {
  const { status } = useSession();
  const repository: JournalRepository | null = useMemo(() => {
    if (status === 'authenticated') return httpJournalRepository;
    if (status === 'unauthenticated') return localJournalRepository;
    return null; // session still loading
  }, [status]);

  const [entries, setEntries] = useState<JournalEntryWithTimestamp[]>([]);

  useEffect(() => {
    if (!repository) return;
    let cancelled = false;
    repository
      .list()
      .then(list => {
        if (!cancelled) setEntries(list);
      })
      .catch(error => console.error('Failed to load journal entries:', error));
    return () => {
      cancelled = true;
    };
  }, [repository]);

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

  return { entries, submitEntry };
}
