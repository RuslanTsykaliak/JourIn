import type { JournalEntryWithTimestamp } from '@/app/types';
import { SaveEntryError, type JournalRepository, type SaveErrorKind } from '../ports/JournalRepository';

export type SubmitEntryResult =
  | { ok: true; entry: JournalEntryWithTimestamp }
  | { ok: false; error: string; kind?: SaveErrorKind; status?: number };

/** Save an entry once. Without a backup, the caller may clear the user's draft only when this returns ok. */
export async function submitEntry(
  repository: JournalRepository,
  entry: JournalEntryWithTimestamp,
  expectedUserId?: string
): Promise<SubmitEntryResult> {
  try {
    return { ok: true, entry: await repository.save(entry, expectedUserId) };
  } catch (error) {
    if (error instanceof SaveEntryError) {
      return { ok: false, error: error.message, kind: error.kind, status: error.status };
    }
    return { ok: false, error: 'Could not reach the server' };
  }
}
