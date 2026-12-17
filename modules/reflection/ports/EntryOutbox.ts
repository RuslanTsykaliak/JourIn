import type { IdentifiedEntry } from '../domain/waitingEntries';

export type OutboxItem = { status: 'waiting' | 'rejected'; entry: IdentifiedEntry };

/** Backups of entries the server has not confirmed yet, kept apart per account. */
export interface EntryOutbox {
  /** Throws when the backup could not be written. */
  put(userId: string, entry: IdentifiedEntry): void;
  /** This account's backups. Unreadable ones are skipped and kept. */
  list(userId: string): OutboxItem[];
  /** Does this browser hold a readable backup of any account? Yes or no only: whose and what stays private. */
  hasAny(): boolean;
  /** The server will never accept it: keep the backup, but stop sending it. */
  markRejected(userId: string, entryId: string): void;
  /** Call only after the server confirmed the entry. True only if the backup was still there. */
  remove(userId: string, entryId: string): boolean;
  /** Calls back when another tab removed a backup, which means that tab saved the entry. Returns the unsubscribe. */
  onRemovedElsewhere(userId: string, callback: (entryId: string) => void): () => void;
}
