// Reflection domain: the Reflection Question shape. No React, Next, Prisma or browser APIs here.
// No runtime imports either: scripts/move-questions.ts runs this file with Node's native TypeScript,
// which can't resolve the `@/` alias (type-only imports are stripped, so they are fine).
import type { CustomTitles } from '@/app/types';

/** Default Questions, in their fixed order. Own Questions keep their title in `<id>_title` in the old shape. */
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

/** Title an Own Question gets when it is added, until the user renames it. */
export const NEW_QUESTION_TITLE = 'New Field';

/**
 * One Reflection Question of a user. `id` is the key its Answer is stored under (a Default Question key or
 * a `customField_*` id). `focuses` holds the ids of its Focuses; empty means it is in none.
 */
export type Question = {
  id: string;
  title: string;
  isDefault: boolean;
  order: number;
  focuses: string[];
};

/** Caps far above real data; the questions route refuses a list past them. */
export const MAX_QUESTIONS = 500;
export const MAX_QUESTION_TITLE_LENGTH = 20_000;
export const QUESTION_ID_PATTERN = /^[A-Za-z0-9_]{1,100}$/;

/** The ids of Template Questions start like this. Otherwise they are stored like Own Questions. */
export const TEMPLATE_QUESTION_PREFIX = 'customField_template_';
export const isTemplateQuestionId = (id: string) => id.startsWith(TEMPLATE_QUESTION_PREFIX);

const TITLE_SUFFIX = '_title';
/** True for the id of a Default Question. */
export const isDefaultKey = (id: string) => (DEFAULT_QUESTION_KEYS as readonly string[]).includes(id);
/** True for a question with its own card. Time Journaling is stored as a question but is a separate section. */
export const hasCard = (question: Question) => question.id !== 'timeJournaling';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
const byOrder = (a: Question, b: Question) => a.order - b.order;

/** The questions sorted by `order`. */
export function inOrder(questions: Question[]): Question[] {
  return [...questions].sort(byOrder);
}

/** Own Question ids of the old list: strings only, each once, never a Default Question key. */
function legacyOwnIds(additionalFields: unknown): string[] {
  if (!Array.isArray(additionalFields)) return [];
  const ids = additionalFields.filter((id): id is string => typeof id === 'string' && id !== '' && !isDefaultKey(id));
  return [...new Set(ids)];
}

function ownQuestion(id: string, title: string, index: number, focuses: string[] = []): Question {
  return { id, title, isDefault: false, order: DEFAULT_QUESTION_KEYS.length + index, focuses };
}

/**
 * The questions kept in the old fields (`customTitles` and `additionalFields`), in the new shape, with the
 * same titles and order. `??`, not `||`: a title the user cleared to '' stays ''. Orphan `<id>_title`
 * keys (no Own Question with that id) and any other stray keys are ignored.
 */
export function questionsFromLegacy(customTitles: unknown, additionalFields: unknown): Question[] {
  const titles = isRecord(customTitles) ? customTitles : {};
  const defaults = DEFAULT_QUESTION_KEYS.map<Question>((id, order) => ({
    id,
    title: text(titles[id]) ?? DEFAULT_QUESTION_TITLES[id],
    isDefault: true,
    order,
    focuses: [],
  }));
  const own = legacyOwnIds(additionalFields).map((id, index) =>
    ownQuestion(id, text(titles[`${id}${TITLE_SUFFIX}`]) ?? NEW_QUESTION_TITLE, index)
  );
  return [...defaults, ...own];
}

/** How many keys of the old `customTitles` are neither a Default Question title nor an `<id>_title`. */
export function strayTitleKeys(customTitles: unknown): number {
  if (!isRecord(customTitles)) return 0;
  return Object.keys(customTitles).filter(key => !isDefaultKey(key) && !key.endsWith(TITLE_SUFFIX)).length;
}

/** The questions in the old `customTitles` shape: Default Question key → title, `<id>_title` → title. */
export function toCustomTitles(questions: Question[]): CustomTitles {
  const titles: CustomTitles = {};
  for (const question of inOrder(questions)) {
    titles[question.isDefault ? question.id : `${question.id}${TITLE_SUFFIX}`] = question.title;
  }
  return titles;
}

/** The Own Question ids in order: the old `additionalFields` shape. */
export function ownQuestionIds(questions: Question[]): string[] {
  return inOrder(questions).filter(question => !question.isDefault).map(question => question.id);
}

/** True when the list holds every Default Question. Defaults can't be deleted, so an empty list is "not moved yet". */
export function isMoved(questions: unknown): questions is Question[] {
  if (!Array.isArray(questions)) return false;
  const ids = new Set(questions.map(question => (isRecord(question) ? question.id : undefined)));
  return DEFAULT_QUESTION_KEYS.every(id => ids.has(id));
}

/**
 * The same Default Questions, with these Own Questions in this order. A kept Own Question keeps its title
 * and focuses; a new one gets NEW_QUESTION_TITLE and `focusesForNew`.
 */
export function withOwnQuestionIds(questions: Question[], ids: string[], focusesForNew: string[] = []): Question[] {
  const byId = new Map(questions.map(question => [question.id, question]));
  const defaults = inOrder(questions).filter(question => question.isDefault);
  const own = legacyOwnIds(ids).map((id, index) => {
    const kept = byId.get(id);
    return kept && !kept.isDefault
      ? { ...kept, order: DEFAULT_QUESTION_KEYS.length + index }
      : ownQuestion(id, NEW_QUESTION_TITLE, index, [...focusesForNew]);
  });
  return [...defaults, ...own];
}

/**
 * Rename one question. `key` is the old `customTitles` key: a Default Question key, or `<id>_title` for an
 * Own Question. A key that matches no question changes nothing.
 */
export function withTitle(questions: Question[], key: string, title: string): Question[] {
  const id = isDefaultKey(key) ? key : key.endsWith(TITLE_SUFFIX) ? key.slice(0, -TITLE_SUFFIX.length) : null;
  const index = questions.findIndex(question => question.id === id && question.isDefault === isDefaultKey(key));
  if (index === -1 || questions[index].title === title) return questions;
  const next = [...questions];
  next[index] = { ...questions[index], title };
  return next;
}

/**
 * The list of a save, except that it can't add or drop a Template Question by accident: a tab opened earlier may
 * not know one yet, or still show one that was removed elsewhere. Only `removed` drops one.
 */
export function keepTemplateQuestions(stored: Question[], list: Question[], removed: string[] = []): Question[] {
  const storedIds = new Set(stored.map(question => question.id));
  const kept = list.filter(question => !isTemplateQuestionId(question.id) || storedIds.has(question.id));
  const ids = new Set([...kept.map(question => question.id), ...removed]);
  const last = kept.reduce((max, question) => Math.max(max, question.order), -1);
  const missing = inOrder(stored).filter(question => isTemplateQuestionId(question.id) && !ids.has(question.id));
  return [...kept, ...missing.map((question, index) => ({ ...question, order: last + 1 + index }))];
}

const comparable = (title: string) => title.replace(/\s+/g, ' ').trim().toLowerCase();

/** Two titles name the same question when they match ignoring case and spaces. */
export function sameQuestionTitle(a: string, b: string): boolean {
  return comparable(a) === comparable(b);
}

/**
 * Merge rule (not wired yet): the server list first, unchanged. Guest Own Questions are added at the end, in
 * guest order, only when no question has the same id or the same title. Default and Template Questions are never
 * added: the account has its own.
 */
export function addGuestQuestions(server: Question[], guest: Question[]): Question[] {
  const merged = inOrder(server);
  let order = merged.reduce((max, question) => Math.max(max, question.order), -1);
  for (const question of inOrder(guest)) {
    if (question.isDefault || isDefaultKey(question.id) || isTemplateQuestionId(question.id)) continue;
    const known = merged.some(other => other.id === question.id || sameQuestionTitle(other.title, question.title));
    if (known) continue;
    order += 1;
    merged.push({ ...question, order });
  }
  return merged;
}

/** True when the list is past a cap the questions route enforces (logged by the move script). */
export function exceedsQuestionCaps(questions: Question[]): boolean {
  return (
    questions.length > MAX_QUESTIONS ||
    questions.some(question => !QUESTION_ID_PATTERN.test(question.id) || question.title.length > MAX_QUESTION_TITLE_LENGTH)
  );
}
