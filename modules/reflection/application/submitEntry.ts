import type { JournalEntryWithTimestamp } from '@/app/types';
import { SaveEntryError, type JournalRepository, type SaveErrorKind } from '../ports/JournalRepository';

export type SubmitEntryResult =
  | { ok: true; entry: JournalEntryWithTimestamp }
  | { ok: false; error: string; kind?: SaveErrorKind; status?: number };

/**
 * May the next waiting entry still be saved after this failure? Yes when the server failed on this entry alone.
 * No when it can't be reached (no status, or a 2xx page that is not ours), asks us to slow down, or needs a sign-in.
 */
export function isFailureOfOneEntry({ kind, status = 0 }: Extract<SubmitEntryResult, { ok: false }>): boolean {
  return kind === 'rejected' || (kind === 'retryable' && status >= 400 && status !== 429);
}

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
