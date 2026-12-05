import type { JournalEntryWithTimestamp } from '@/app/types';
import { SaveEntryError, type JournalRepository } from '../ports/JournalRepository';

export const LOCAL_ENTRIES_KEY = 'jourin_past_entries';

/** Guest storage in the browser. */
export const localJournalRepository: JournalRepository = {
  async list() {
    const saved = localStorage.getItem(LOCAL_ENTRIES_KEY);
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.error('Failed to parse past entries from localStorage', error);
      localStorage.removeItem(LOCAL_ENTRIES_KEY);
      return [];
    }
  },

  async save(entry) {
    const existing = await this.list();
    // Guests keep every entry; when the browser storage is full the save fails and nothing is dropped.
    const updated: JournalEntryWithTimestamp[] = [entry, ...existing];
    try {
      localStorage.setItem(LOCAL_ENTRIES_KEY, JSON.stringify(updated));
    } catch {
      throw new SaveEntryError('Browser storage is full');
    }
    return entry;
  },
};
