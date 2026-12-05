// Reflection domain: pure rules for a journal entry. No React, Next, Prisma or browser APIs here.
import type { CustomTitles, JournalEntries } from '@/app/types';

/** Built-in Reflection Questions. Their titles live in CustomTitles; extra questions keep theirs in `<key>_title`. */
export const DEFAULT_QUESTION_KEYS = [
  'whatWentWell',
  'whatILearned',
  'whatWouldDoDifferently',
  'nextStep',
  'timeJournaling',
] as const;

export const DEFAULT_QUESTION_TITLES: CustomTitles = {
  whatWentWell: 'What went well today?',
  whatILearned: 'What did I learn today?',
  whatWouldDoDifferently: 'What would I do differently?',
  nextStep: 'What’s my next step?',
  timeJournaling: 'Time Journaling',
};

const isDefaultQuestion = (key: string) => (DEFAULT_QUESTION_KEYS as readonly string[]).includes(key);
const isTitleKey = (key: string) => key.endsWith('_title');

export function emptyAnswers(): JournalEntries {
  return { whatWentWell: '', whatILearned: '', whatWouldDoDifferently: '', nextStep: '', timeJournaling: '' };
}

export type EntryValidation =
  | { ok: true }
  | { ok: false; reason: 'empty' }
  | { ok: false; reason: 'missing-title'; answer: string };

/** Every answered question must have a title, and at least one question must be answered. */
export function validateEntry(answers: JournalEntries, customTitles: CustomTitles): EntryValidation {
  let hasAnswer = false;
  for (const key of Object.keys(answers)) {
    if (isTitleKey(key)) continue;
    const value = answers[key];
    if (typeof value !== 'string' || value.trim() === '') continue;
    hasAnswer = true;

    // `??` (not `||`): a title the user cleared to '' must count as missing, not fall back to the default.
    const title = isDefaultQuestion(key)
      ? (customTitles[key] ?? DEFAULT_QUESTION_TITLES[key] ?? '')
      : ((answers[`${key}_title`] as string | undefined) ?? '');

    if (title.trim() === '') {
      return { ok: false, reason: 'missing-title', answer: value };
    }
  }
  return hasAnswer ? { ok: true } : { ok: false, reason: 'empty' };
}

/**
 * Titles stored with the entry: the current question titles plus each extra question's title and answer.
 * The history view reads extra questions from here, so the shape must stay as-is until the
 * Reflection Question model replaces it.
 */
export function entryTitles(answers: JournalEntries, customTitles: CustomTitles): CustomTitles {
  const titles: CustomTitles = { ...customTitles };
  for (const key of Object.keys(answers)) {
    if (!isTitleKey(key)) continue;
    titles[key] = answers[key] as string;
    const baseKey = key.slice(0, -'_title'.length);
    if (answers[baseKey]) {
      titles[baseKey] = answers[baseKey] as string;
    }
  }
  return titles;
}

/**
 * After a successful save, clear what was submitted but keep anything typed while the save was in flight.
 * Question titles always stay.
 */
export function clearSubmittedAnswers(current: JournalEntries, submitted: JournalEntries): JournalEntries {
  const next: JournalEntries = { ...emptyAnswers() };
  for (const key of Object.keys(current)) {
    const value = current[key];
    if (isTitleKey(key)) {
      next[key] = value;
    } else if (value !== submitted[key]) {
      next[key] = value;
    }
    // Otherwise the answer was submitted: default questions reset to '', extra questions drop the answer.
  }
  return next;
}
