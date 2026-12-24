// Reflection domain: Focus rules. No React, Next, Prisma or browser APIs here.
// Runtime imports are relative `.ts` paths only: scripts/move-questions.ts loads this file with Node's
// native TypeScript, which can't resolve the `@/` alias.
import { addGuestQuestions, type Question } from './question.ts';

/** A named group of Reflection Questions. A question keeps the ids of its focuses in `Question.focuses` (its ticks). */
export type Focus = { id: string; name: string };
export type QuestionsAndFocuses = { questions: Question[]; focuses: Focus[] };

export const MAX_FOCUS_NAME_LENGTH = 30;
/** More would need a search in the list. */
export const MAX_FOCUSES = 100;
/** The names of the two views that are not a Focus, so no Focus may be called that. */
export const ALL_QUESTIONS = 'All';
export const NO_FOCUS = 'No focus';

/** What counts in a name. Case, spaces and dots don't, as in Gmail addresses: "Job search" is also "job.search". */
const comparable = (name: string) => name.normalize('NFC').replace(/[\s.]+/g, '').toLowerCase();
/** A name of only dots and spaces is no name, so it never matches another one. */
const sameFocusName = (a: string, b: string) => comparable(a) !== '' && comparable(a) === comparable(b);

export type FocusNameProblem =
  | { reason: 'empty' }
  | { reason: 'too-long' }
  | { reason: 'all' }
  | { reason: 'no-focus' }
  | { reason: 'duplicate'; existing: string }
  | { reason: 'too-many' };
export type FocusNameCheck = { ok: true; name: string } | ({ ok: false } & FocusNameProblem);

/** The trimmed name, or why it can't be used. `exceptId`: the Focus being renamed, which may keep its own name. */
export function checkFocusName(text: string, focuses: Focus[], exceptId?: string): FocusNameCheck {
  const name = text.trim();
  if (comparable(name) === '') return { ok: false, reason: 'empty' };
  if ([...name].length > MAX_FOCUS_NAME_LENGTH) return { ok: false, reason: 'too-long' };
  if (sameFocusName(name, ALL_QUESTIONS)) return { ok: false, reason: 'all' };
  if (sameFocusName(name, NO_FOCUS)) return { ok: false, reason: 'no-focus' };
  const others = focuses.filter(focus => focus.id !== exceptId);
  const existing = others.find(focus => sameFocusName(focus.name, name));
  if (existing) return { ok: false, reason: 'duplicate', existing: existing.name };
  if (others.length >= MAX_FOCUSES) return { ok: false, reason: 'too-many' };
  return { ok: true, name };
}

/**
 * True when the server may store this Focus name, whatever other focuses exist. "No focus" is refused only on
 * the page: a focus may have got that name before it was reserved, and its entries and saves must keep working.
 */
export function isFocusName(text: string): boolean {
  const check = checkFocusName(text, []);
  return check.ok || check.reason === 'no-focus';
}

/** A question shows in All (`null`) and in its own focuses. One with no Focus shows only in All. */
export function isShownIn(question: Question, focusId: string | null): boolean {
  return focusId === null || question.focuses.includes(focusId);
}

/** The questions with these focuses for one question. */
export function withTicks(questions: Question[], questionId: string, focusIds: string[]): Question[] {
  return questions.map(question =>
    question.id === questionId ? { ...question, focuses: [...new Set(focusIds)] } : question
  );
}

/** Drops ticks of focuses that don't exist, so a question left with none shows only in All, with the icon for no Focus. */
export function withoutUnknownFocuses({ questions, focuses }: QuestionsAndFocuses): QuestionsAndFocuses {
  const known = new Set(focuses.map(focus => focus.id));
  return {
    questions: questions.map(question => ({ ...question, focuses: question.focuses.filter(id => known.has(id)) })),
    focuses,
  };
}

/**
 * The questions with the focuses that are stored for them. The focuses that came with a save are ignored: a
 * tab opened earlier may hold old ones. A question that is not stored yet has no focus.
 */
export function keepFocuses(questions: Question[], stored: Question[]): Question[] {
  const byId = new Map(stored.map(question => [question.id, question.focuses]));
  return questions.map(question => ({ ...question, focuses: byId.get(question.id) ?? [] }));
}

/** What a save changes about focuses. A save without it changes none, so an old tab can't undo newer ticks. */
export type FocusChanges = {
  /** New focuses, and renamed ones under the same id. */
  put: Focus[];
  /** Question id → its full tick list, only for questions the user changed. */
  ticks: Record<string, string[]>;
};

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every(id => b.includes(id));

/** What the user changed since `base`, the last list the storage confirmed. Null when no focus changed. */
export function focusChanges(base: QuestionsAndFocuses, current: QuestionsAndFocuses): FocusChanges | null {
  const names = new Map(base.focuses.map(focus => [focus.id, focus.name]));
  const put = current.focuses.filter(focus => names.get(focus.id) !== focus.name);
  const before = new Map(base.questions.map(question => [question.id, question.focuses]));
  const ticks = current.questions
    .filter(question => !sameIds(before.get(question.id) ?? [], question.focuses))
    .map(question => [question.id, question.focuses] as const);
  return put.length > 0 || ticks.length > 0 ? { put, ticks: Object.fromEntries(ticks) } : null;
}

/** The new question list with the stored focuses, plus only the focus changes the save asks for. */
export function applyFocusChanges(
  stored: QuestionsAndFocuses,
  questions: Question[],
  changes?: FocusChanges | null
): QuestionsAndFocuses {
  const focuses = [...stored.focuses];
  for (const { id, name } of changes?.put ?? []) {
    const index = focuses.findIndex(focus => focus.id === id);
    if (index !== -1) focuses[index] = { id, name };
    else if (focuses.length < MAX_FOCUSES) focuses.push({ id, name });
  }
  // A Map, so a question id such as "constructor" never finds something built in.
  const ticks = new Map(Object.entries(changes?.ticks ?? {}));
  const kept = keepFocuses(questions, stored.questions).map(question => {
    const ids = ticks.get(question.id);
    return ids ? { ...question, focuses: [...new Set(ids)] } : question;
  });
  return withoutUnknownFocuses({ questions: kept, focuses });
}

/**
 * Merge rule (not wired yet, like addGuestQuestions): server focuses and questions stay as they are, and guest
 * ones are only added. A guest Focus with the name of a known one is not added; its ticks move to that one.
 * Only added questions bring ticks, so a guest's ticks on Default Questions are not carried over.
 */
export function addGuestFocuses(server: QuestionsAndFocuses, guest: QuestionsAndFocuses): QuestionsAndFocuses {
  const focuses = [...server.focuses];
  const accountIds = new Map<string, string>();
  for (const focus of guest.focuses) {
    const known = focuses.find(other => other.id === focus.id || sameFocusName(other.name, focus.name));
    if (!known && focuses.length >= MAX_FOCUSES) continue;
    if (!known) focuses.push(focus);
    accountIds.set(focus.id, (known ?? focus).id);
  }
  const guestQuestions = guest.questions.map(question => ({
    ...question,
    focuses: [...new Set(question.focuses.flatMap(id => accountIds.get(id) ?? []))],
  }));
  return { questions: addGuestQuestions(server.questions, guestQuestions), focuses };
}
