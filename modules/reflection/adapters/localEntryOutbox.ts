import { isEntryId } from '../domain/entryId';
import type { EntryOutbox, OutboxItem } from '../ports/EntryOutbox';

/** One key per entry, so two tabs can never overwrite each other's backups. */
export const OUTBOX_PREFIX = 'jourin_outbox:';
const VERSION = 1;

const userPrefix = (userId: string) => `${OUTBOX_PREFIX}${userId}:`;
const outboxKey = (userId: string, entryId: string) => `${userPrefix(userId)}${entryId}`;

/** The entry id in a key of this user, or null for any other key. */
function entryIdOf(key: string | null, userId: string): string | null {
  if (!key?.startsWith(userPrefix(userId))) return null;
  const id = key.slice(userPrefix(userId).length);
  return isEntryId(id) ? id : null;
}

function parse(raw: string | null, entryId: string): OutboxItem | null {
  try {
    const value = JSON.parse(raw ?? '');
    const readable =
      value?.v === VERSION &&
      (value.status === 'waiting' || value.status === 'rejected') &&
      value.entry?.id === entryId &&
      Number.isInteger(value.entry.timestamp);
    return readable ? { status: value.status, entry: value.entry } : null;
  } catch {
    return null;
  }
}

function write(key: string, item: OutboxItem) {
  const raw = JSON.stringify({ v: VERSION, ...item });
  localStorage.setItem(key, raw);
  // The fields are cleared on the strength of this backup, so make sure it is really there.
  if (localStorage.getItem(key) !== raw) throw new Error('The backup was not stored');
}

/** Backups in this browser's localStorage. */
export const localEntryOutbox: EntryOutbox = {
  put(userId, entry) {
    write(outboxKey(userId, entry.id), { status: 'waiting', entry });
  },

  list(userId) {
    const items: OutboxItem[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        const entryId = entryIdOf(key, userId);
        if (!key || !entryId) continue;
        const item = parse(localStorage.getItem(key), entryId);
        if (item) items.push(item);
        else console.error('A waiting entry in this browser could not be read; it is kept.');
      }
    } catch {
      console.error('The waiting entries in this browser could not be read.'); // storage is blocked
    }
    return items;
  },

  hasAny() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(OUTBOX_PREFIX)) continue;
        if (parse(localStorage.getItem(key), key.slice(key.lastIndexOf(':') + 1))) return true;
      }
    } catch {
      // Storage is blocked, so there are no backups to announce.
    }
    return false;
  },

  markRejected(userId, entryId) {
    const key = outboxKey(userId, entryId);
    try {
      const item = parse(localStorage.getItem(key), entryId);
      if (item) write(key, { ...item, status: 'rejected' });
    } catch {
      // Still kept as waiting: it is sent once more on the next open and rejected again.
    }
  },

  remove(userId, entryId) {
    const key = outboxKey(userId, entryId);
    try {
      if (localStorage.getItem(key) === null) return false;
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  },

  onRemovedElsewhere(userId, callback) {
    const listener = (event: StorageEvent) => {
      // `key` is null when the whole storage was cleared: that says nothing about saving.
      const entryId = event.newValue === null ? entryIdOf(event.key, userId) : null;
      if (entryId) callback(entryId);
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  },
};
