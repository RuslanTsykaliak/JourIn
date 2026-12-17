import type { IdentifiedEntry } from '../domain/waitingEntries';
import type { EntryOutbox } from '../ports/EntryOutbox';
import type { JournalRepository } from '../ports/JournalRepository';
import { submitEntry, type SubmitEntryResult } from './submitEntry';

export type SendEntryResult =
  /** `backupRemoved`: false when there was no backup, or another tab already finished this entry. */
  | (Extract<SubmitEntryResult, { ok: true }> & { backupRemoved: boolean })
  | Extract<SubmitEntryResult, { ok: false }>;

/**
 * Send an entry to the server, with one more attempt when it gave no usable answer. Both attempts carry
 * the same id, so a lost reply never duplicates the entry. The backup goes only after the server confirmed.
 */
export async function sendEntry(
  repository: JournalRepository,
  outbox: EntryOutbox,
  userId: string,
  entry: IdentifiedEntry
): Promise<SendEntryResult> {
  let result = await submitEntry(repository, entry, userId);
  // "Too many requests" (429) waits for the next trigger: sending again at once would only make it worse.
  if (!result.ok && result.kind === 'retryable' && result.status !== 429) {
    result = await submitEntry(repository, entry, userId);
  }
  if (result.ok) return { ...result, backupRemoved: outbox.remove(userId, entry.id) };
  if (result.kind === 'rejected') outbox.markRejected(userId, entry.id);
  return result;
}
