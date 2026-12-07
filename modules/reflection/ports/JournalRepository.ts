import type { JournalEntryWithTimestamp } from '@/app/types';

/** Where a user's journal entries are kept: the browser for guests, the server for signed-in users. */
export interface JournalRepository {
  list(): Promise<JournalEntryWithTimestamp[]>;
  /** Resolves with the stored entry, or rejects with SaveEntryError. Never resolves without saving. */
  save(entry: JournalEntryWithTimestamp): Promise<JournalEntryWithTimestamp>;
  /** Guest only: true when some stored history could not be read (it is kept, never deleted). */
  hasUnreadableHistory?(): Promise<boolean>;
}

export class SaveEntryError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'SaveEntryError';
  }
}
