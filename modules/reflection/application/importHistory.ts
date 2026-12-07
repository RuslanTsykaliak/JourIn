import type { CustomTitles, JournalEntryWithTimestamp } from '@/app/types';
import { DEFAULT_QUESTION_KEYS } from '../domain/entry';
import { answeredQuestions } from '../domain/entryText';
import { entryFingerprint } from '../domain/entryFingerprint';
import { decodeHistory, type DecodedEntry } from '../domain/markdownCodec';
import type { ImportStore, NewStoredEntry, StoredEntryRow } from '../ports/ImportStore';

export type ImportResult = { added: number; skipped: number; failed: number } | { error: 'no-entries' };

const isDefaultKey = (key: string) => (DEFAULT_QUESTION_KEYS as readonly string[]).includes(key);
const textOrEmpty = (value: unknown) => (typeof value === 'string' ? value : '');

/** A stored row in the shape the rest of the app reads (answeredQuestions, export). */
export function storedRowToEntry(row: StoredEntryRow): JournalEntryWithTimestamp {
  return {
    timestamp: new Date(row.createdAt).getTime(),
    whatWentWell: textOrEmpty(row.whatWentWell),
    whatILearned: textOrEmpty(row.whatILearned),
    whatWouldDoDifferently: textOrEmpty(row.whatWouldDoDifferently),
    nextStep: textOrEmpty(row.nextStep),
    timeJournaling: textOrEmpty(row.timeJournaling),
    customTitles: row.customTitles && typeof row.customTitles === 'object' ? (row.customTitles as CustomTitles) : {},
    dynamicFields:
      row.dynamicFields && typeof row.dynamicFields === 'object' ? (row.dynamicFields as Record<string, string>) : {},
  };
}

/** Default questions go to their columns (title in customTitles[key]); extras to dynamicFields (title in customTitles[key_title]). */
export function toStoredEntry(entry: DecodedEntry): NewStoredEntry {
  const data: NewStoredEntry = {
    createdAt: new Date(entry.at),
    whatWentWell: '',
    whatILearned: '',
    whatWouldDoDifferently: '',
    nextStep: '',
    timeJournaling: '',
    customTitles: {},
    dynamicFields: {},
  };
  for (const { key, title, answer } of entry.answers) {
    if (isDefaultKey(key)) {
      (data as unknown as Record<string, string>)[key] = answer;
      data.customTitles[key] = title;
    } else {
      data.dynamicFields[key] = answer;
      data.customTitles[`${key}_title`] = title;
    }
  }
  return data;
}

const fingerprintOf = (entry: JournalEntryWithTimestamp) => entryFingerprint(entry.timestamp, answeredQuestions(entry));

/**
 * Add the entries of an uploaded file. Entries already there (same second, same answers) are
 * skipped; nothing is ever updated or deleted. Entries that can't be read or saved are counted.
 */
export async function importHistory(
  store: ImportStore,
  { text, tz, userId }: { text: string; tz: string; userId: string }
): Promise<ImportResult> {
  const decoded = decodeHistory(text, tz);
  if (decoded.headingsFound === 0) return { error: 'no-entries' };

  let added = 0;
  let skipped = 0;
  let failed = decoded.failed;
  if (decoded.entries.length === 0) return { added, skipped, failed };

  // A loop, not Math.min(...times): spreading a huge file's entries can overflow the call stack.
  let first = Infinity;
  let last = -Infinity;
  for (const entry of decoded.entries) {
    if (entry.at < first) first = entry.at;
    if (entry.at > last) last = entry.at;
  }
  const existing = await store.listBetween(userId, new Date(first - 1000), new Date(last + 1000));
  const seen = new Set(existing.map(row => fingerprintOf(storedRowToEntry(row))));

  for (const entry of decoded.entries) {
    const data = toStoredEntry(entry);
    const fingerprint = fingerprintOf(storedRowToEntry(data));
    if (seen.has(fingerprint)) {
      skipped++;
      continue;
    }
    try {
      await store.create(userId, data);
      seen.add(fingerprint);
      added++;
    } catch {
      failed++;
    }
  }
  return { added, skipped, failed };
}
