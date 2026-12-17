import type { JournalEntryWithTimestamp } from '@/app/types';

/** Where a user's journal entries are kept: the browser for guests, the server for signed-in users. */
export interface JournalRepository {
  list(): Promise<JournalEntryWithTimestamp[]>;
  /**
   * Resolves with the stored entry, or rejects with SaveEntryError. Never resolves without saving.
   * `expectedUserId` goes with an entry that has an id: the save is refused when another account is signed in.
   */
  save(entry: JournalEntryWithTimestamp, expectedUserId?: string): Promise<JournalEntryWithTimestamp>;
  /** Guest only: true when some stored history could not be read (it is kept, never deleted). */
  hasUnreadableHistory?(): Promise<boolean>;
}

/**
 * Why the server did not save an entry:
 * - retryable: no usable answer, or one that may change, so sending the same entry again may work;
 * - signed-out / wrong-account: works again once the right account is signed in;
 * - rejected: the server will never accept this entry.
 */
export type SaveErrorKind = 'retryable' | 'signed-out' | 'wrong-account' | 'rejected';

export class SaveEntryError extends Error {
  constructor(message: string, readonly status?: number, readonly kind?: SaveErrorKind) {
    super(message);
    this.name = 'SaveEntryError';
  }
}
