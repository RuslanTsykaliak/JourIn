import type { JournalEntryWithTimestamp } from '@/app/types';
import { SaveEntryError, type JournalRepository } from '../ports/JournalRepository';

export type SubmitEntryResult =
  | { ok: true; entry: JournalEntryWithTimestamp }
  | { ok: false; error: string };

/** Save an entry. The caller may clear the user's draft only when this returns ok. */
export async function submitEntry(
  repository: JournalRepository,
  entry: JournalEntryWithTimestamp
): Promise<SubmitEntryResult> {
  try {
    return { ok: true, entry: await repository.save(entry) };
  } catch (error) {
    if (error instanceof SaveEntryError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: 'Could not reach the server' };
  }
}
