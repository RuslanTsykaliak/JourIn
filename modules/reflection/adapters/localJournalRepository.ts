import type { JournalEntryWithTimestamp } from '@/app/types';
import { SaveEntryError, type JournalRepository } from '../ports/JournalRepository';

export const LOCAL_ENTRIES_KEY = 'jourin_past_entries';
/** Unreadable history is copied here (plus Date.now()) before anything new is written. Never removed. */
export const UNREADABLE_BACKUP_PREFIX = 'jourin_past_entries_unreadable_';

type Stored =
  | { kind: 'empty' }
  | { kind: 'list'; items: unknown[] }
  | { kind: 'unreadable'; raw: string };

function readStored(): Stored {
  const raw = localStorage.getItem(LOCAL_ENTRIES_KEY);
  if (raw === null || raw === '') return { kind: 'empty' };
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? { kind: 'list', items: parsed } : { kind: 'unreadable', raw };
  } catch {
    return { kind: 'unreadable', raw };
  }
}

const isEntryLike = (item: unknown): item is JournalEntryWithTimestamp =>
  typeof item === 'object' && item !== null && !Array.isArray(item);

function backupKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(UNREADABLE_BACKUP_PREFIX)) keys.push(key);
  }
  return keys;
}

/** Copy the unreadable text to a new key. Never overwrites a backup; skips text already backed up. Throws if storage is full. */
function backupUnreadable(raw: string) {
  if (backupKeys().some(key => localStorage.getItem(key) === raw)) return;
  const base = `${UNREADABLE_BACKUP_PREFIX}${Date.now()}`;
  let key = base;
  for (let n = 1; localStorage.getItem(key) !== null; n++) key = `${base}_${n}`;
  localStorage.setItem(key, raw);
}

/** Guest storage in the browser. Stored history is never deleted, even when it can't be read. */
export const localJournalRepository: JournalRepository = {
  async list() {
    const stored = readStored();
    if (stored.kind !== 'list') {
      if (stored.kind === 'unreadable') console.error('Past entries in this browser could not be read; they are kept.');
      return [];
    }
    return stored.items.filter(isEntryLike);
  },

  async save(entry) {
    const stored = readStored();
    let existing: unknown[] = [];
    if (stored.kind === 'unreadable') {
      try {
        backupUnreadable(stored.raw);
      } catch {
        throw new SaveEntryError('Browser storage is full');
      }
    } else if (stored.kind === 'list') {
      existing = stored.items; // the whole list, including items list() hides
    }
    // Guests keep every entry; when the browser storage is full the save fails and nothing is dropped.
    try {
      localStorage.setItem(LOCAL_ENTRIES_KEY, JSON.stringify([entry, ...existing]));
    } catch {
      throw new SaveEntryError('Browser storage is full');
    }
    return entry;
  },

  async hasUnreadableHistory() {
    return readStored().kind === 'unreadable' || backupKeys().length > 0;
  },
};
