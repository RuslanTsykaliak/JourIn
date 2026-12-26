// Reflection domain: Focus rules. No React, Next, Prisma or browser APIs here.
// Runtime imports are relative `.ts` paths only: scripts/move-questions.ts loads this file with Node's
// native TypeScript, which can't resolve the `@/` alias.
import { addGuestQuestions, hasCard, isTemplateQuestionId, keepTemplateQuestions, type Question } from './question.ts';

/** A named group of Reflection Questions. A question keeps the ids of its focuses in `Question.focuses` (its ticks). */
export type Focus = { id: string; name: string };
/** The ids of the ready-made Focuses start like this. */
export const TEMPLATE_FOCUS_PREFIX = 'focus_template_';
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
export const sameFocusName = (a: string, b: string) => comparable(a) !== '' && comparable(a) === comparable(b);

export type FocusNameProblem =
  | { reason: 'empty' }
  | { reason: 'too-long' }
  | { reason: 'all' }
  | { reason: 'no-focus' }
  | { reason: 'duplicate'; existing: string }
  | { reason: 'too-many' };
export type FocusNameCheck = { ok: true; name: string } | ({ ok: false } & FocusNameProblem);

/** The trimmed name, or why it can't be used. `exceptId`: the Focus being renamed, which may always keep its name. */
export function checkFocusName(text: string, focuses: Focus[], exceptId?: string): FocusNameCheck {
  const name = text.trim();
  if (exceptId !== undefined && focuses.some(focus => focus.id === exceptId && focus.name === name)) return { ok: true, name };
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

/** What the page shows: every question, those in no Focus, or those of one Focus. */
export type FocusView = { kind: 'all' } | { kind: 'no-focus' } | { kind: 'focus'; focusId: string };
export const ALL_VIEW: FocusView = { kind: 'all' };
export const NO_FOCUS_VIEW: FocusView = { kind: 'no-focus' };

/** A question shows in All, and in its own focuses. One with no Focus shows in No focus instead. */
export function isShownIn(question: Question, view: FocusView): boolean {
  switch (view.kind) {
    case 'all':
      return true;
    case 'no-focus':
      return question.focuses.length === 0;
    case 'focus':
      return question.focuses.includes(view.focusId);
  }
}

/** What the view is called on the page. */
export function viewName(view: FocusView, focuses: Focus[]): string {
  if (view.kind === 'no-focus') return NO_FOCUS;
  return (view.kind === 'focus' && focuses.find(focus => focus.id === view.focusId)?.name) || ALL_QUESTIONS;
}

/** Time Journaling never counts: it has no card, so it can't be given a Focus. */
export function hasQuestionWithoutFocus(questions: Question[]): boolean {
  return questions.some(question => hasCard(question) && question.focuses.length === 0);
}

/** The questions with these focuses for one question. */
export function withTicks(questions: Question[], questionId: string, focusIds: string[]): Question[] {
  return questions.map(question =>
    question.id === questionId ? { ...question, focuses: [...new Set(focusIds)] } : question
  );
}

/** Drops ticks of focuses that don't exist, so a question left with none is one without a Focus. */
export function withoutUnknownFocuses({ questions, focuses }: QuestionsAndFocuses): QuestionsAndFocuses {
  const known = new Set(focuses.map(focus => focus.id));
  return {
    questions: questions.map(question => ({ ...question, focuses: question.focuses.filter(id => known.has(id)) })),
    focuses,
  };
}

/** Deletes a Focus. Its questions stay, without its tick. */
export function withoutFocus({ questions, focuses }: QuestionsAndFocuses, focusId: string): QuestionsAndFocuses {
  return withoutUnknownFocuses({ questions, focuses: focuses.filter(focus => focus.id !== focusId) });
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
  /** New focuses. */
  put: Focus[];
  /** Question id → its full tick list, only for questions the user changed. */
  ticks: Record<string, string[]>;
  /** Template Questions the user removed. They are never dropped just because the list lacks them. */
  removedQuestions?: string[];
  /** Apart from `put`, so a rename in an old tab never brings back a Focus that was deleted elsewhere. */
  renamedFocuses?: Focus[];
  /** The ids of deleted focuses. */
  removedFocuses?: string[];
  /** Template Questions that went with a deleted Focus, with the title they had. One that changed elsewhere stays. */
  unusedQuestions?: { id: string; title: string }[];
};

/** The Focus list itself changes, not only which questions are in it. */
export const changesFocusList = ({ put, renamedFocuses = [], removedFocuses = [] }: FocusChanges) =>
  put.length + renamedFocuses.length + removedFocuses.length > 0;

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every(id => b.includes(id));

/** What the user changed since `base`, the last list the storage confirmed. Null when it is only the question list. */
export function focusChanges(base: QuestionsAndFocuses, current: QuestionsAndFocuses): FocusChanges | null {
  const names = new Map(base.focuses.map(focus => [focus.id, focus.name]));
  const put = current.focuses.filter(focus => !names.has(focus.id));
  const renamed = current.focuses.filter(focus => names.has(focus.id) && names.get(focus.id) !== focus.name);
  const left = new Set(current.focuses.map(focus => focus.id));
  const deleted = base.focuses.map(focus => focus.id).filter(id => !left.has(id));
  // Without the deleted focuses, so a delete sends no tick list that could undo another device's ticks.
  const kept = deleted.length > 0 ? deleted.reduce(withoutFocus, base) : base;
  const before = new Map(kept.questions.map(question => [question.id, question.focuses]));
  const ticks = current.questions
    .filter(question => !sameIds(before.get(question.id) ?? [], question.focuses))
    .map(question => [question.id, question.focuses] as const);
  const deletedIds = new Set(deleted);
  const now = new Set(current.questions.map(question => question.id));
  const gone = base.questions.filter(({ id }) => isTemplateQuestionId(id) && !now.has(id));
  const isUnused = ({ focuses }: Question) => focuses.length > 0 && focuses.every(id => deletedIds.has(id));
  const unused = gone.filter(isUnused).map(({ id, title }) => ({ id, title }));
  const removed = gone.filter(question => !isUnused(question)).map(question => question.id);
  const changes: FocusChanges = {
    put,
    ticks: Object.fromEntries(ticks),
    ...(removed.length > 0 && { removedQuestions: removed }),
    ...(renamed.length > 0 && { renamedFocuses: renamed }),
    ...(deleted.length > 0 && { removedFocuses: deleted }),
    ...(unused.length > 0 && { unusedQuestions: unused }),
  };
  return changesFocusList(changes) || ticks.length > 0 || removed.length > 0 ? changes : null;
}

/** The Template Questions this save drops: an unused one only while nobody renamed it or gave it another Focus. */
export function droppedQuestions(stored: QuestionsAndFocuses, changes?: FocusChanges | null): string[] {
  const titles = new Map(changes?.unusedQuestions?.map(({ id, title }) => [id, title]));
  const left = new Set(stored.focuses.map(focus => focus.id).filter(id => !changes?.removedFocuses?.includes(id)));
  const unused = stored.questions.filter(({ id, title, focuses }) => titles.get(id) === title && !focuses.some(id => left.has(id)));
  return [...(changes?.removedQuestions ?? []), ...unused.map(question => question.id)];
}

/** The new question list with the stored focuses and Template Questions, plus only the changes the save asks for. */
export function applyFocusChanges(
  stored: QuestionsAndFocuses,
  questions: Question[],
  changes?: FocusChanges | null
): QuestionsAndFocuses {
  const newNames = new Map(changes?.renamedFocuses?.map(focus => [focus.id, focus.name]));
  const focuses = stored.focuses
    .filter(focus => !changes?.removedFocuses?.includes(focus.id))
    .map(focus => ({ ...focus, name: newNames.get(focus.id) ?? focus.name }));
  for (const { id, name } of changes?.put ?? []) {
    const index = focuses.findIndex(focus => focus.id === id);
    if (index !== -1) focuses[index] = { id, name };
    else if (focuses.length < MAX_FOCUSES) focuses.push({ id, name });
  }
  // A Map, so a question id such as "constructor" never finds something built in.
  const ticks = new Map(Object.entries(changes?.ticks ?? {}));
  const list = keepTemplateQuestions(stored.questions, questions, droppedQuestions(stored, changes));
  const kept = keepFocuses(list, stored.questions).map(question => {
    const ids = ticks.get(question.id);
    return ids ? { ...question, focuses: [...new Set(ids)] } : question;
  });
  return withoutUnknownFocuses({ questions: kept, focuses });
}

/**
 * Merge rule (not wired yet, like addGuestQuestions): server focuses and questions stay as they are, and guest
 * ones are only added. A guest Focus with the name of a known one is not added; its ticks move to that one.
 * A Template's Focus is never added: the account has its own.
 * Only added questions bring ticks, so a guest's ticks on Default Questions are not carried over.
 */
export function addGuestFocuses(server: QuestionsAndFocuses, guest: QuestionsAndFocuses): QuestionsAndFocuses {
  const focuses = [...server.focuses];
  const accountIds = new Map<string, string>();
  for (const focus of guest.focuses) {
    const known = focuses.find(other => other.id === focus.id || sameFocusName(other.name, focus.name));
    if (!known && (focus.id.startsWith(TEMPLATE_FOCUS_PREFIX) || focuses.length >= MAX_FOCUSES)) continue;
    if (!known) focuses.push(focus);
    accountIds.set(focus.id, (known ?? focus).id);
  }
  const guestQuestions = guest.questions.map(question => ({
    ...question,
    focuses: [...new Set(question.focuses.flatMap(id => accountIds.get(id) ?? []))],
  }));
  return { questions: addGuestQuestions(server.questions, guestQuestions), focuses };
}
