import type { JournalEntryWithTimestamp } from '@/app/types';
import { SaveEntryError, type JournalRepository, type SaveErrorKind } from '../ports/JournalRepository';

type ServerEntry = Partial<JournalEntryWithTimestamp> & { createdAt: string };

function fromServer(entry: ServerEntry): JournalEntryWithTimestamp {
  return {
    ...entry,
    whatWentWell: entry.whatWentWell || '',
    whatILearned: entry.whatILearned || '',
    whatWouldDoDifferently: entry.whatWouldDoDifferently || '',
    nextStep: entry.nextStep || '',
    timeJournaling: entry.timeJournaling || '',
    customTitles: entry.customTitles || {},
    timestamp: new Date(entry.createdAt).getTime(),
  };
}

/** Custom-question titles at the top level are also copied into customTitles, as the server expects. */
export function toServer(entry: JournalEntryWithTimestamp): JournalEntryWithTimestamp {
  const customTitles = { ...(entry.customTitles || {}) };
  for (const key of Object.keys(entry)) {
    if (key.startsWith('customField_') && key.endsWith('_title') && typeof entry[key] === 'string') {
      customTitles[key] = entry[key] as string;
    }
  }
  return { ...entry, customTitles };
}

const isValidTime = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** How long one save may take, reply included. */
export const SAVE_TIMEOUT_MS = 15_000;

/** `isOurs`: the body is our route's JSON error, not a page from something in front of it. */
async function readError(response: Response): Promise<{ message: string; code?: string; isOurs: boolean }> {
  let code: string | undefined;
  try {
    const body = await response.json();
    if (typeof body?.code === 'string') code = body.code;
    if (typeof body?.error === 'string') return { message: body.error, code, isOurs: true };
    if (typeof body?.message === 'string') return { message: body.message, code, isOurs: false };
  } catch {
    // Body wasn't JSON; fall through to the status text.
  }
  if (response.status === 429) return { message: 'Too many requests, please wait a moment', code, isOurs: false };
  return { message: `Server error (${response.status})`, code, isOurs: false };
}

/** Only a refusal that is certain to repeat is final. A firewall page or a missing route may be gone next time. */
function errorKind(status: number, isOurs: boolean, code?: string): SaveErrorKind {
  if (status === 401) return 'signed-out';
  if (status === 403 && code === 'wrong-account') return 'wrong-account';
  if (status === 413 || (isOurs && (status === 400 || status === 409))) return 'rejected';
  return 'retryable';
}

/** Runs `request` for at most `ms`, reading the reply included. */
async function withTimeout<T>(ms: number, request: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new SaveEntryError('The server did not answer in time', undefined, 'retryable'));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([request(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Signed-in storage through /api/journal. */
export const httpJournalRepository: JournalRepository = {
  async list() {
    const response = await fetch('/api/journal');
    if (!response.ok) {
      throw new Error((await readError(response)).message);
    }
    const entries = await response.json();
    return Array.isArray(entries) ? entries.map(fromServer) : [];
  },

  save(entry, expectedUserId) {
    return withTimeout(SAVE_TIMEOUT_MS, async signal => {
      let response: Response;
      try {
        response = await fetch('/api/journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...toServer(entry), ...(expectedUserId && { expectedUserId }) }),
          signal,
        });
      } catch {
        throw new SaveEntryError('Could not reach the server', undefined, 'retryable');
      }
      if (!response.ok) {
        const { message, code, isOurs } = await readError(response);
        throw new SaveEntryError(message, response.status, errorKind(response.status, isOurs, code));
      }
      const saved: ServerEntry | null = await response.json().catch(() => null);
      // Not this entry, such as a Wi-Fi login page: the server has not confirmed anything.
      if (!saved || !isValidTime(saved.createdAt) || (entry.id && saved.id !== entry.id)) {
        throw new SaveEntryError('The server sent an unreadable answer', response.status, 'retryable');
      }
      return fromServer(saved);
    });
  },
};
