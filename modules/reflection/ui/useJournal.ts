'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import type { JournalEntryWithTimestamp } from '@/app/types';
import type { JournalRepository } from '../ports/JournalRepository';
import { localJournalRepository } from '../adapters/localJournalRepository';
import { httpJournalRepository } from '../adapters/httpJournalRepository';
import { localEntryOutbox } from '../adapters/localEntryOutbox';
import { sendEntry } from '../application/sendEntry';
import {
  isFailureOfOneEntry,
  submitEntry as submitEntryUseCase,
  type SubmitEntryResult,
} from '../application/submitEntry';
import { ENTRY_ID_RANDOM_BYTES, newEntryId } from '../domain/entryId';
import { insertSaved, isSameEntry, isSameLocalDay, mergeEntries, type IdentifiedEntry } from '../domain/waitingEntries';

export const UNREADABLE_HISTORY_MESSAGE =
  'Some of your past entries could not be read. They are kept safe in this browser.';

/** Why a waiting entry is not in the database yet. 'waiting' covers everything a retry may solve. */
export type UnsavedReason = 'waiting' | 'signed-out' | 'wrong-account' | 'rejected';
export type UnsavedEntry = { id: string; reason: UnsavedReason; sending: boolean };

type WaitingItem = {
  userId: string;
  entry: IdentifiedEntry;
  /** null during the first attempts after the click: there is nothing to report yet. */
  reason: UnsavedReason | null;
  sending: boolean;
};

type Saved = { scope: string | null; entries: JournalEntryWithTimestamp[] };

interface UseJournalOptions {
  /** Called once per entry that should count for today's streak, after its save was confirmed. */
  onEntrySaved?: () => void | Promise<void>;
}

/**
 * The user's journal: guests use the browser, signed-in users the server. Only one source is ever queried.
 * A signed-in entry is backed up in the browser first and stays in `waiting` until the server confirms it.
 */
export function useJournal({ onEntrySaved }: UseJournalOptions = {}) {
  const { data: session, status } = useSession();
  const userId = status === 'authenticated' ? session?.user?.id : undefined;
  const repository: JournalRepository | null = useMemo(() => {
    if (status === 'authenticated') return httpJournalRepository;
    if (status === 'unauthenticated') return localJournalRepository;
    return null; // session still loading
  }, [status]);
  // Whose history it is. Everything kept in state is tagged with it, so it never shows under another account.
  const scope = status === 'authenticated' ? `user:${userId ?? ''}` : status === 'unauthenticated' ? 'guest' : null;

  const [saved, setSaved] = useState<Saved>({ scope: null, entries: [] });
  const [loadError, setLoadError] = useState<string | null>(null);
  // Bumped by reload() to read the history again (e.g. after an upload).
  const [reloadCount, setReloadCount] = useState(0);

  // The ref is the truth (a retry loop needs it between renders); the state mirrors it for rendering.
  const waitingRef = useRef<WaitingItem[]>([]);
  const [waiting, setWaiting] = useState<WaitingItem[]>([]);
  const updateWaiting = useCallback((change: (items: WaitingItem[]) => WaitingItem[]) => {
    waitingRef.current = change(waitingRef.current);
    setWaiting(waitingRef.current);
  }, []);

  const inFlightRef = useRef(new Set<string>());
  const retryLoopsRef = useRef(new Map<string, { again: boolean }>());
  /** The last entry sent without a backup: trying again with unchanged text must reuse its id. */
  const unbackedRef = useRef<{ userId: string; content: string; id: string; timestamp: number } | null>(null);

  const currentUserRef = useRef(userId);
  const onEntrySavedRef = useRef(onEntrySaved);
  useEffect(() => {
    currentUserRef.current = userId;
    onEntrySavedRef.current = onEntrySaved;
  });

  useEffect(() => {
    if (!repository) return;
    // A different source (guest vs account, or another account): never show one's entries under the other.
    setSaved({ scope, entries: [] });
    setLoadError(null);
    let cancelled = false;
    repository
      .list()
      .then(async list => {
        const unreadable = (await repository.hasUnreadableHistory?.()) ?? false;
        if (cancelled) return;
        if (unreadable) setLoadError(UNREADABLE_HISTORY_MESSAGE);
        // Keep entries saved while the list was loading (they may not be in it yet).
        setSaved(({ entries: savedMeanwhile }) => {
          const missing = savedMeanwhile.filter(added => !list.some(stored => isSameEntry(stored, added)));
          return {
            scope,
            entries: scope === 'guest' ? [...missing, ...list] : missing.reduceRight(insertSaved, list),
          };
        });
      })
      .catch(error => {
        console.error('Failed to load journal entries:', error);
        if (!cancelled) setLoadError('Your past entries could not be loaded. Reload the page to try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [repository, scope, reloadCount]);

  const reload = useCallback(() => setReloadCount(count => count + 1), []);

  /** Add a saved entry, unless the page shows another account by now. */
  const addSaved = useCallback((owner: string | null, entry: JournalEntryWithTimestamp) => {
    setSaved(current => {
      if (current.scope !== owner) return current;
      const entries = owner === 'guest' ? [entry, ...current.entries] : insertSaved(current.entries, entry);
      return { scope: owner, entries };
    });
  }, []);

  /** The streak is extra: when it fails, the entry is still saved. */
  const notifySaved = useCallback(async () => {
    try {
      await onEntrySavedRef.current?.();
    } catch (error) {
      console.error('Entry saved, but updating the streak failed:', error);
    }
  }, []);

  /** Send one entry of this user and settle its waiting item. The caller checked that it is not in flight. */
  const send = useCallback(
    async (owner: string, entry: IdentifiedEntry, backedUp: boolean): Promise<SubmitEntryResult> => {
      const patch = (change: Partial<WaitingItem>) =>
        updateWaiting(items => items.map(item => (item.entry.id === entry.id ? { ...item, ...change } : item)));

      inFlightRef.current.add(entry.id);
      patch({ sending: true });
      const result = await sendEntry(httpJournalRepository, localEntryOutbox, owner, entry);
      inFlightRef.current.delete(entry.id);

      if (!result.ok) {
        const reason = !result.kind || result.kind === 'retryable' ? 'waiting' : result.kind;
        patch({ sending: false, reason });
        return result;
      }
      updateWaiting(items => items.filter(item => item.entry.id !== entry.id));
      addSaved(`user:${owner}`, result.entry);
      // Whoever removed the backup counts the entry, so two tabs or a resend never count it twice.
      const counts = (!backedUp || result.backupRemoved) && isSameLocalDay(entry.timestamp, Date.now());
      if (counts && currentUserRef.current === owner) void notifySaved();
      return result;
    },
    [addSaved, notifySaved, updateWaiting]
  );

  /** Send this user's waiting entries one at a time, oldest first. Stops when none of them can be saved now. */
  const retryAll = useCallback(
    async (owner: string, { again = false } = {}) => {
      const running = retryLoopsRef.current.get(owner);
      if (running) {
        running.again ||= again; // e.g. back online while the loop still waits for a lost request
        return;
      }
      const loop = { again: false };
      retryLoopsRef.current.set(owner, loop);
      do {
        loop.again = false;
        const tried = new Set<string>();
        while (currentUserRef.current === owner) {
          const [next] = waitingRef.current
            .filter(item => item.userId === owner && item.reason !== 'rejected')
            .filter(({ entry }) => !inFlightRef.current.has(entry.id) && !tried.has(entry.id))
            .sort((a, b) => a.entry.timestamp - b.entry.timestamp);
          if (!next) break;
          tried.add(next.entry.id);
          const result = await send(owner, next.entry, true);
          if (!result.ok && !isFailureOfOneEntry(result)) break;
        }
      } while (loop.again);
      retryLoopsRef.current.delete(owner);
    },
    [send]
  );

  // App open (or another account): show this user's backups and send them. Independent of the history load.
  useEffect(() => {
    if (!userId) return;
    updateWaiting(items => [
      ...items,
      ...localEntryOutbox
        .list(userId)
        .filter(({ entry }) => !items.some(item => item.entry.id === entry.id))
        .map(({ status: reason, entry }) => ({ userId, entry, reason, sending: false })),
    ]);
    void retryAll(userId);

    const handleOnline = () => void retryAll(userId, { again: true });
    window.addEventListener('online', handleOnline);
    const unsubscribe = localEntryOutbox.onRemovedElsewhere(userId, entryId => {
      const item = waitingRef.current.find(({ entry }) => entry.id === entryId);
      if (!item) return;
      updateWaiting(items => items.filter(other => other !== item));
      addSaved(`user:${userId}`, item.entry);
    });
    return () => {
      window.removeEventListener('online', handleOnline);
      unsubscribe();
    };
  }, [userId, retryAll, updateWaiting, addSaved]);

  // Signed out: say that entries are waiting, but not whose or what. Checked again when a late save finishes.
  const [hasBackups, setHasBackups] = useState(false);
  useEffect(() => {
    setHasBackups(status === 'unauthenticated' && localEntryOutbox.hasAny());
  }, [status, waiting]);
  const waitingForSignIn = status === 'unauthenticated' && hasBackups;

  /** "Try again" on one waiting entry. */
  const retry = useCallback(
    (entryId: string) => {
      const item = waitingRef.current.find(({ entry }) => entry.id === entryId);
      if (!item || item.userId !== currentUserRef.current || item.reason === 'rejected') return;
      if (!inFlightRef.current.has(entryId)) void send(item.userId, item.entry, true);
    },
    [send]
  );

  /**
   * Save an entry. Signed in: `onBackedUp` runs synchronously with the entry's id once the backup is written,
   * and from then on the caller may clear the user's text. If it never runs, the text must stay until this
   * resolves with ok.
   */
  const submitEntry = useCallback(
    async (entry: JournalEntryWithTimestamp, onBackedUp?: (entryId: string) => void): Promise<SubmitEntryResult> => {
      if (!repository) {
        return { ok: false, error: 'Still loading your account' };
      }
      if (!userId) {
        // Guests: the browser is the only storage, so there is nothing to back up.
        const result = await submitEntryUseCase(repository, entry);
        if (result.ok) {
          addSaved(scope, result.entry);
          await notifySaved();
        }
        return result;
      }

      // Without the focus: the same text tried again from another focus is still the same entry (US055).
      const content = JSON.stringify({ ...entry, timestamp: 0, focus: undefined });
      const last = unbackedRef.current;
      const identity =
        last?.userId === userId && last.content === content
          ? { id: last.id, timestamp: last.timestamp }
          : {
              id: newEntryId(entry.timestamp, crypto.getRandomValues(new Uint8Array(ENTRY_ID_RANDOM_BYTES))),
              timestamp: entry.timestamp,
            };
      const identified: IdentifiedEntry = { ...entry, ...identity };

      let backedUp = false;
      try {
        localEntryOutbox.put(userId, identified);
        backedUp = true;
      } catch {
        console.error('The entry could not be backed up in this browser; its text stays until the server confirms.');
      }
      if (backedUp) {
        unbackedRef.current = null;
        updateWaiting(items => [...items, { userId, entry: identified, reason: null, sending: true }]);
        try {
          onBackedUp?.(identified.id);
        } catch (error) {
          console.error('Clearing the fields failed:', error); // the entry must still be sent
        }
      } else {
        unbackedRef.current = { userId, content, ...identity };
      }

      const result = await send(userId, identified, backedUp);
      // Confirmed, or our route says the id belongs to someone else (409): the next submit needs a new id.
      const idIsSpent = result.ok || (result.kind === 'rejected' && result.status === 409);
      if (idIsSpent && unbackedRef.current?.id === identity.id) unbackedRef.current = null;
      // The database is back, though the browser may never have been offline: send the older waiting entries now.
      // A round that is already running (say, stuck on a slow request) goes round once more instead.
      if (result.ok) void retryAll(userId, { again: true });
      return result;
    },
    [repository, userId, scope, addSaved, notifySaved, send, updateWaiting, retryAll]
  );

  /** Backed up here and not confirmed by the server yet, whoever is signed in now. Refused entries count too. */
  const isWaiting = useCallback((entryId: string) => waiting.some(({ entry }) => entry.id === entryId), [waiting]);

  const savedEntries = useMemo(() => (saved.scope === scope ? saved.entries : []), [saved, scope]);
  const own = useMemo(
    () =>
      waiting.filter(item => item.userId === userId && !savedEntries.some(stored => isSameEntry(stored, item.entry))),
    [waiting, userId, savedEntries]
  );
  const entries = useMemo(() => mergeEntries(own.map(item => item.entry), savedEntries), [own, savedEntries]);
  const unsaved = useMemo(
    () =>
      own.flatMap(({ entry, reason, sending }): UnsavedEntry[] => (reason ? [{ id: entry.id, reason, sending }] : [])),
    [own]
  );

  return { entries, unsaved, waitingForSignIn, loadError, submitEntry, isWaiting, retry, reload };
}
