// Reflection domain: entries on their way to the server. No React, Next, Prisma or browser APIs here.
import type { JournalEntryWithTimestamp } from '@/app/types';

/** An entry with the id it got in the browser. */
export type IdentifiedEntry = JournalEntryWithTimestamp & { id: string };

/** The same entry? By id; by written time when one of them has no id. */
export function isSameEntry(a: JournalEntryWithTimestamp, b: JournalEntryWithTimestamp): boolean {
  return a.id && b.id ? a.id === b.id : a.timestamp === b.timestamp;
}

/** Waiting entries first (newest on top), without those that are already in the saved history. */
export function mergeEntries(
  waiting: JournalEntryWithTimestamp[],
  saved: JournalEntryWithTimestamp[]
): JournalEntryWithTimestamp[] {
  const unsaved = waiting.filter(entry => !saved.some(stored => isSameEntry(stored, entry)));
  return [...unsaved.sort((a, b) => b.timestamp - a.timestamp), ...saved];
}

/** Put a saved entry at its place in a newest-first history. An entry that is already there is replaced. */
export function insertSaved(
  history: JournalEntryWithTimestamp[],
  saved: JournalEntryWithTimestamp
): JournalEntryWithTimestamp[] {
  const others = history.filter(entry => !isSameEntry(entry, saved));
  const index = others.findIndex(entry => entry.timestamp <= saved.timestamp);
  return index === -1 ? [...others, saved] : [...others.slice(0, index), saved, ...others.slice(index)];
}

/** The same calendar day in the user's own time zone (the browser's). */
export function isSameLocalDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}
