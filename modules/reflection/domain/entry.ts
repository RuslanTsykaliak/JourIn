// Reflection domain: pure rules for a journal entry. No React, Next, Prisma or browser APIs here.
import type { CustomTitles, JournalEntries } from '@/app/types';

import { DEFAULT_QUESTION_KEYS, DEFAULT_QUESTION_TITLES, NEW_QUESTION_TITLE } from './question';

// The question constants live with the Question shape; re-exported so existing imports keep working.
export { DEFAULT_QUESTION_KEYS, DEFAULT_QUESTION_TITLES, NEW_QUESTION_TITLE };

export const isDefaultQuestion = (key: string) => (DEFAULT_QUESTION_KEYS as readonly string[]).includes(key);
const isTitleKey = (key: string) => key.endsWith('_title');
const titleKey = (key: string) => `${key}_title`;

/** True when the question still has its built-in title. Exact match: any edit, even a space, counts as a change. */
export function isDefaultTitle(key: string, title: string | undefined): boolean {
  return isDefaultQuestion(key) && title === DEFAULT_QUESTION_TITLES[key];
}

export function emptyAnswers(): JournalEntries {
  return { whatWentWell: '', whatILearned: '', whatWouldDoDifferently: '', nextStep: '', timeJournaling: '' };
}

/** True when the question has a non-blank answer. */
export function hasAnswer(answers: JournalEntries, key: string): boolean {
  const value = answers[key];
  return typeof value === 'string' && value.trim() !== '';
}

/** How many of these hidden questions have a non-blank answer. */
export function hiddenAnswerCount(answers: JournalEntries, hiddenIds: string[]): number {
  return hiddenIds.filter(id => hasAnswer(answers, id)).length;
}

/** The questions on screen: the default questions, then the user's extra questions in order. */
export function questionKeys(extraKeys: string[]): string[] {
  return [...DEFAULT_QUESTION_KEYS, ...extraKeys];
}

/**
 * The saved order without duplicates, then the on-screen questions it doesn't know yet. Saved ids that are
 * not on screen are kept: they may belong to the account while a guest uses the same browser.
 */
export function mergeQuestionOrder(saved: string[], onScreen: string[]): string[] {
  return [...new Set([...saved, ...onScreen])];
}

/** Put a new question directly after another one, or at the end when that one is not in the order. */
export function insertQuestionAfter(order: string[], afterId: string, newId: string): string[] {
  const index = order.indexOf(afterId);
  if (index === -1) return [...order, newId];
  return [...order.slice(0, index + 1), newId, ...order.slice(index + 1)];
}

/**
 * Drag one shown question onto another while some questions are hidden (US055). The shown ones move among
 * their own places; hidden questions, and ids that are not on this page, keep theirs.
 */
export function reorderShown(order: string[], shownIds: string[], activeId: string, overId: string): string[] {
  const isShown = new Set(shownIds);
  const shown = order.filter(id => isShown.has(id));
  const from = shown.indexOf(activeId);
  const to = shown.indexOf(overId);
  if (from === -1 || to === -1) return order;
  shown.splice(to, 0, ...shown.splice(from, 1));
  let next = 0;
  return order.map(id => (isShown.has(id) ? shown[next++] : id));
}

/**
 * Keep only the answers (and extra-question titles) of the questions on screen. Anything left over from
 * a removed question is dropped. An extra question with no stored title gets NEW_QUESTION_TITLE;
 * a title the user cleared to '' stays '' so it still counts as missing.
 */
export function normalizeDraft(answers: JournalEntries, extraKeys: string[]): JournalEntries {
  const next: JournalEntries = emptyAnswers();
  for (const key of DEFAULT_QUESTION_KEYS) {
    const value = answers[key];
    if (typeof value === 'string') next[key] = value;
  }
  for (const key of extraKeys) {
    const value = answers[key];
    if (typeof value === 'string') next[key] = value;
    const title = answers[titleKey(key)];
    next[titleKey(key)] = typeof title === 'string' ? title : NEW_QUESTION_TITLE;
  }
  return next;
}

export type EntryValidation =
  | { ok: true }
  | { ok: false; reason: 'empty' }
  | { ok: false; reason: 'missing-title'; answer: string; questionKey: string };

/**
 * Every answered question on screen must have a title, and at least one must be answered.
 * Answers of questions that are not on screen are ignored.
 */
export function validateEntry(answers: JournalEntries, customTitles: CustomTitles, extraKeys: string[]): EntryValidation {
  let hasAnswer = false;
  for (const key of questionKeys(extraKeys)) {
    const value = answers[key];
    if (typeof value !== 'string' || value.trim() === '') continue;
    hasAnswer = true;

    // `??` (not `||`): a title the user cleared to '' must count as missing, not fall back to the default.
    const title = isDefaultQuestion(key)
      ? (customTitles[key] ?? DEFAULT_QUESTION_TITLES[key] ?? '')
      : ((answers[titleKey(key)] as string | undefined) ?? '');

    if (title.trim() === '') {
      return { ok: false, reason: 'missing-title', answer: value, questionKey: key };
    }
  }
  return hasAnswer ? { ok: true } : { ok: false, reason: 'empty' };
}

/** The longest answer the server stores. The browser checks it before sending and the route checks it again. */
export const MAX_ANSWER_LENGTH = 20_000;

/** The first question whose answer is too long, or null. */
export function findTooLongAnswer(
  answers: JournalEntries,
  customTitles: CustomTitles,
  extraKeys: string[]
): { questionKey: string; title: string } | null {
  const key = questionKeys(extraKeys).find(key => {
    const value = answers[key];
    return typeof value === 'string' && value.length > MAX_ANSWER_LENGTH;
  });
  if (!key) return null;
  const title = isDefaultQuestion(key)
    ? (customTitles[key] ?? DEFAULT_QUESTION_TITLES[key])
    : ((answers[titleKey(key)] as string | undefined) ?? NEW_QUESTION_TITLE);
  return { questionKey: key, title };
}

/**
 * What a new entry stores: the answered questions, with the title of each extra one. Default questions stay as
 * '' when unanswered, so their placeholders in the user's own post template still become empty.
 */
export function onlyAnswered(answers: JournalEntries): JournalEntries {
  const next = emptyAnswers();
  for (const key of Object.keys(answers)) {
    if (isTitleKey(key) || !hasAnswer(answers, key)) continue;
    next[key] = answers[key];
    if (!isDefaultQuestion(key) && titleKey(key) in answers) next[titleKey(key)] = answers[titleKey(key)];
  }
  return next;
}

/** Titles stored with the entry: those of the answered questions on screen. */
export function entryTitles(answers: JournalEntries, customTitles: CustomTitles, extraKeys: string[]): CustomTitles {
  const titles: CustomTitles = {};
  for (const [key, value] of Object.entries(customTitles)) {
    if (!isTitleKey(key) && hasAnswer(answers, key)) titles[key] = value;
  }
  for (const key of extraKeys) {
    const title = answers[titleKey(key)];
    if (typeof title === 'string' && hasAnswer(answers, key)) titles[titleKey(key)] = title;
  }
  return titles;
}

// Letters, digits and combining marks, plus apostrophes and hyphens ("don't", "well-being").
const ENDS_WITH_WORD_CHAR = /[\p{L}\p{N}\p{M}'’-]$/u;
const STARTS_WITH_WORD_CHAR = /^[\p{L}\p{N}\p{M}'’-]/u;
// A number cut at its decimal point or comma ("v1." → "v1.2", "3," → "3,50").
const ENDS_WITH_NUMBER_AND_SEPARATOR = /\p{N}[.,]$/u;
const STARTS_WITH_DIGIT = /^\p{N}/u;

/**
 * What a field keeps after its submitted text was saved:
 * - unchanged → nothing;
 * - text appended that starts a new word (after a space, new line or punctuation) → just the added
 *   text, without leading spaces/new lines;
 * - text appended that continues the last submitted word ("fix" → "fixes") or number ("v1." → "v1.2")
 *   → the whole current text;
 * - empty at submit, or any other change → the whole current text (never lose writing).
 */
function remainingText(current: string, submitted: string | undefined): string {
  if (current === submitted) return '';
  if (submitted && current.startsWith(submitted)) {
    const added = current.slice(submitted.length);
    if (ENDS_WITH_WORD_CHAR.test(submitted) && STARTS_WITH_WORD_CHAR.test(added)) return current;
    if (ENDS_WITH_NUMBER_AND_SEPARATOR.test(submitted) && STARTS_WITH_DIGIT.test(added)) return current;
    return added.trimStart();
  }
  return current;
}

/**
 * After a successful save, clear what was submitted but keep anything typed while the save was in flight
 * (only the new part, when text was appended). Question titles always stay.
 */
export function clearSubmittedAnswers(current: JournalEntries, submitted: JournalEntries): JournalEntries {
  const next: JournalEntries = { ...emptyAnswers() };
  for (const key of Object.keys(current)) {
    const value = current[key];
    if (isTitleKey(key)) {
      next[key] = value;
      continue;
    }
    const submittedValue = submitted[key];
    const remaining =
      typeof value === 'string'
        ? remainingText(value, typeof submittedValue === 'string' ? submittedValue : undefined)
        : value === submittedValue
          ? ''
          : value;
    // Nothing left: default questions reset to '', extra questions drop the answer.
    if (remaining !== '') next[key] = remaining;
  }
  return next;
}
