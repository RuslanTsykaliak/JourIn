import type { CustomTitles, JournalEntryWithTimestamp } from '@/app/types';
import { DEFAULT_QUESTION_KEYS, DEFAULT_QUESTION_TITLES } from './entry';

/** One answered Reflection Question of a saved entry. */
export type AnsweredQuestion = { key: string; title: string; answer: string };

/** Keys on a stored entry that are never answers. */
export const METADATA_KEYS = new Set([
  'timestamp', 'customTitles', 'userGoal', 'promptTemplate', 'dynamicFields',
  'id', 'userId', 'createdAt', 'updatedAt', 'clientId', 'focus',
]);

const isDefaultKey = (key: string) => (DEFAULT_QUESTION_KEYS as readonly string[]).includes(key);
const isAnswer = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

/**
 * The answered questions of an entry, each once, with the title it was saved under:
 * defaults first (fixed order), then guest extras (top-level customField_N, insertion order),
 * then signed-in extras (dynamicFields).
 */
export function answeredQuestions(entry: JournalEntryWithTimestamp): AnsweredQuestion[] {
  const customTitles: CustomTitles =
    entry.customTitles && typeof entry.customTitles === 'object' ? entry.customTitles : {};
  const questions: AnsweredQuestion[] = [];
  const seen = new Set<string>();
  const add = (key: string, answer: string, title: string) => {
    seen.add(key);
    questions.push({ key, title, answer });
  };

  for (const key of DEFAULT_QUESTION_KEYS) {
    const answer = entry[key];
    if (!isAnswer(answer)) continue;
    add(key, answer, text(entry[`${key}_title`]) ?? text(customTitles[key]) ?? text(DEFAULT_QUESTION_TITLES[key]) ?? key);
  }

  for (const key of Object.keys(entry)) {
    if (seen.has(key) || isDefaultKey(key) || METADATA_KEYS.has(key) || key.endsWith('_title')) continue;
    const answer = entry[key];
    if (!isAnswer(answer)) continue;
    add(key, answer, text(entry[`${key}_title`]) ?? text(customTitles[`${key}_title`]) ?? key);
  }

  const dynamicFields = entry.dynamicFields;
  if (dynamicFields && typeof dynamicFields === 'object') {
    for (const [key, answer] of Object.entries(dynamicFields)) {
      if (seen.has(key) || !isAnswer(answer)) continue;
      add(key, answer, text(customTitles[`${key}_title`]) ?? key);
    }
  }

  return questions;
}

/** `--- Journal Entry Monday, 12/7/2026, 10:30:00 AM ---` in the browser's local time. */
export function entryHeading(timestamp: number): string {
  const when = new Date(timestamp).toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  return `--- Journal Entry ${when} ---`;
}

/** The "Copy Text" of one entry. */
export function formatEntryText(entry: JournalEntryWithTimestamp): string {
  const body = answeredQuestions(entry).map(q => `${q.title}:\n${q.answer}`).join('\n\n');
  return `${entryHeading(entry.timestamp)}\n${body}`;
}

/** "Copy All History": each entry's Copy Text, in the order given, separated by a blank line. */
export function formatHistoryText(entries: JournalEntryWithTimestamp[]): string {
  return entries.map(formatEntryText).join('\n\n');
}
