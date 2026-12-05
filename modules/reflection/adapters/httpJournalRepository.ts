import type { JournalEntryWithTimestamp } from '@/app/types';
import { SaveEntryError, type JournalRepository } from '../ports/JournalRepository';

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

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.error === 'string') return body.error;
    if (typeof body?.message === 'string') return body.message;
  } catch {
    // Body wasn't JSON; fall through to the status text.
  }
  if (response.status === 429) return 'Too many requests, please wait a moment';
  return `Server error (${response.status})`;
}

/** Signed-in storage through /api/journal. */
export const httpJournalRepository: JournalRepository = {
  async list() {
    const response = await fetch('/api/journal');
    if (!response.ok) {
      throw new Error(await errorMessage(response));
    }
    const entries = await response.json();
    return Array.isArray(entries) ? entries.map(fromServer) : [];
  },

  async save(entry) {
    const response = await fetch('/api/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toServer(entry)),
    });
    if (!response.ok) {
      throw new SaveEntryError(await errorMessage(response), response.status);
    }
    return fromServer(await response.json());
  },
};
