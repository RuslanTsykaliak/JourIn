import {
  inOrder,
  isMoved,
  isTemplateQuestionId,
  keepTemplateQuestions,
  ownQuestionIds,
  questionsFromLegacy,
  toCustomTitles,
  type Question,
} from '../domain/question';
import {
  applyFocusChanges,
  changesFocusList,
  droppedQuestions,
  focusChanges,
  withoutUnknownFocuses,
  type Focus,
  type FocusChanges,
  type QuestionsAndFocuses,
} from '../domain/focus';
import { addTemplates } from '../domain/templates';
import type { QuestionRepository } from '../ports/QuestionRepository';

/** A guest's questions in the new shape. */
export const QUESTIONS_KEY = 'jourin_questions';
/** The old guest keys: read once for the move, then kept in step (mirror) until the removal story. */
export const LEGACY_TITLES_KEY = 'jourin_custom_titles';
export const LEGACY_FIELDS_KEY = 'jourin_additional_fields';

/**
 * A guest's focuses, and which questions are in them. Kept apart from `jourin_questions`, because a tab opened
 * before US055 rewrites that key and would wipe them. The questions there always have `focuses: []`.
 */
export const FOCUSES_KEY = 'jourin_focuses';
/** Unreadable focuses are copied here (plus Date.now()) before anything new is written. Never removed. */
export const UNREADABLE_FOCUSES_PREFIX = 'jourin_focuses_unreadable_';

/**
 * A guest's Template Questions once more. The key exists = the Templates were added. A tab opened before US057
 * doesn't know this key, so it can't lose them by rewriting `jourin_questions`.
 */
export const TEMPLATES_KEY = 'jourin_templates';

type StoredFocuses = { v: 1; focuses: Focus[]; ticks: Record<string, string[]> };
type StoredQuestions = { v: 1; questions: Question[] };

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** What an old guest key holds: missing, readable (the parsed value), or there but unreadable. */
type LegacyRead = { value: unknown; unreadable: boolean };

function readLegacy(key: string, isValid: (value: unknown) => boolean): LegacyRead {
  const raw = localStorage.getItem(key);
  if (raw === null) return { value: null, unreadable: false };
  try {
    const value: unknown = JSON.parse(raw);
    return isValid(value) ? { value, unreadable: false } : { value: null, unreadable: true };
  } catch {
    return { value: null, unreadable: true };
  }
}

const isTitles = (value: unknown) => value === null || (typeof value === 'object' && !Array.isArray(value));

const isQuestion = (value: unknown): value is Question => {
  const q = value as Question;
  return (
    typeof q === 'object' && q !== null &&
    typeof q.id === 'string' && typeof q.title === 'string' && typeof q.isDefault === 'boolean' &&
    typeof q.order === 'number' && Array.isArray(q.focuses) && q.focuses.every(id => typeof id === 'string')
  );
};

/** The stored list, or null when it is missing or can't be read. */
function readQuestions(): Question[] | null {
  const stored = readJson(QUESTIONS_KEY) as Partial<StoredQuestions> | null;
  if (stored?.v !== 1 || !Array.isArray(stored.questions) || !stored.questions.every(isQuestion)) return null;
  return isMoved(stored.questions) ? inOrder(stored.questions) : null;
}

function writeQuestions(questions: Question[]) {
  const stored: StoredQuestions = { v: 1, questions: questions.map(question => ({ ...question, focuses: [] })) };
  localStorage.setItem(QUESTIONS_KEY, JSON.stringify(stored));
}

const isIdList = (value: unknown): value is string[] => Array.isArray(value) && value.every(id => typeof id === 'string');
const isFocus = (value: unknown): value is Focus => {
  const focus = value as Focus | null;
  return typeof focus === 'object' && focus !== null && typeof focus.id === 'string' && typeof focus.name === 'string';
};
const isStoredFocuses = (value: unknown): value is StoredFocuses => {
  const stored = value as StoredFocuses | null;
  return (
    typeof stored === 'object' && stored !== null && stored.v === 1 &&
    Array.isArray(stored.focuses) && stored.focuses.every(isFocus) &&
    typeof stored.ticks === 'object' && stored.ticks !== null && Object.values(stored.ticks).every(isIdList)
  );
};

const noFocuses = (): StoredFocuses => ({ v: 1, focuses: [], ticks: {} });

/** The stored focuses; `unreadable` holds the raw text when it is there but can't be read. */
function readFocuses(): StoredFocuses & { unreadable?: string } {
  const stored = readJson(FOCUSES_KEY);
  if (isStoredFocuses(stored)) return stored;
  try {
    const raw = localStorage.getItem(FOCUSES_KEY);
    return raw === null ? noFocuses() : { ...noFocuses(), unreadable: raw };
  } catch {
    return noFocuses(); // storage is blocked
  }
}

/** Puts a guest's ticks on the questions. */
function withStoredTicks(questions: Question[], { focuses, ticks }: StoredFocuses): QuestionsAndFocuses {
  const byId = new Map(Object.entries(ticks));
  return { questions: questions.map(question => ({ ...question, focuses: byId.get(question.id) ?? [] })), focuses };
}

/** Reads the key again and writes only the changes, so another tab's focuses stay. Throws when storage is full. */
function writeFocusChanges(questions: Question[], changes: FocusChanges) {
  const stored = readFocuses();
  if (stored.unreadable !== undefined) backupUnreadableFocuses(stored.unreadable);
  const next = applyFocusChanges(withStoredTicks(questions, stored), questions, changes);
  const ticks = new Map(Object.entries(stored.ticks)); // a question only another tab knows keeps its ticks
  for (const { id, focuses } of next.questions) {
    if (focuses.length > 0) ticks.set(id, focuses);
    else ticks.delete(id);
  }
  const written: StoredFocuses = { v: 1, focuses: next.focuses, ticks: Object.fromEntries(ticks) };
  localStorage.setItem(FOCUSES_KEY, JSON.stringify(written));
}

/** The Template Questions kept apart: null when the Templates were not added yet. */
function readTemplateQuestions(): Question[] | null | 'unreadable' {
  try {
    if (localStorage.getItem(TEMPLATES_KEY) === null) return null;
  } catch {
    return 'unreadable'; // storage is blocked
  }
  const stored = readJson(TEMPLATES_KEY) as Partial<StoredQuestions> | null;
  return stored?.v === 1 && Array.isArray(stored.questions) && stored.questions.every(isQuestion) ? stored.questions : 'unreadable';
}

function writeTemplateQuestions(questions: Question[]) {
  const templates = questions.filter(question => isTemplateQuestionId(question.id)).map(question => ({ ...question, focuses: [] }));
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify({ v: 1, questions: templates } satisfies StoredQuestions));
}

/** The guest's questions with their focuses. The first time, the Templates are added and stored. */
function withTemplates(questions: Question[]): QuestionsAndFocuses {
  const templates = readTemplateQuestions();
  const focuses = readFocuses();
  const list = Array.isArray(templates) ? keepTemplateQuestions(templates, questions) : questions;
  const data = withoutUnknownFocuses(withStoredTicks(list, focuses));
  if (templates !== null || focuses.unreadable !== undefined) return data;
  try {
    const next = addTemplates(data);
    const changes = focusChanges(data, next);
    writeQuestions(next.questions);
    if (changes) writeFocusChanges(next.questions, changes);
    writeTemplateQuestions(next.questions); // last: until it is there, the next load tries again
    return next;
  } catch (error) {
    console.error('Failed to add the templates; the next load tries again', error);
    return data;
  }
}

/** Never overwrites an earlier copy. */
function backupUnreadableFocuses(raw: string) {
  const base = `${UNREADABLE_FOCUSES_PREFIX}${Date.now()}`;
  let key = base;
  for (let n = 1; localStorage.getItem(key) !== null; n++) key = `${base}_${n}`;
  localStorage.setItem(key, raw);
}

/**
 * A guest load. `complete` is false when an old guest key is there but can't be read: the questions are only
 * what could be read, so nothing may be pruned or saved over the stored keys.
 */
export type BrowserLoad = QuestionsAndFocuses & { complete: boolean };

/** Guest storage that also answers synchronously, so the page can show a guest's questions in the first render pass. */
export type BrowserQuestionRepository = QuestionRepository & {
  loadNow(): BrowserLoad;
  saveNow(data: QuestionsAndFocuses, changes: FocusChanges | null): void;
};

/**
 * Guest storage in this browser. The first load moves the old keys into `jourin_questions` with the same
 * titles and order, and adds the Templates (US057); a later load only reads. Loading never changes the old keys.
 * When an old key can't be read, nothing is moved, so the next load tries again. Call only after hydration.
 */
export const localQuestionRepository: BrowserQuestionRepository = {
  loadNow() {
    const stored = readQuestions();
    if (stored) return { ...withTemplates(stored), complete: true };
    const titles = readLegacy(LEGACY_TITLES_KEY, isTitles);
    const fields = readLegacy(LEGACY_FIELDS_KEY, Array.isArray);
    const moved = questionsFromLegacy(titles.value, fields.value);
    if (titles.unreadable || fields.unreadable) {
      return { ...withoutUnknownFocuses(withStoredTicks(moved, readFocuses())), complete: false };
    }
    try {
      writeQuestions(moved);
    } catch (error) {
      // Storage full or blocked: the questions still show; the move is tried again on the next load.
      console.error('Failed to move the questions to the new shape', error);
    }
    return { ...withTemplates(moved), complete: true };
  },

  saveNow({ questions }, changes) {
    const templates = readTemplateQuestions();
    const added = Array.isArray(templates);
    const dropped = () => droppedQuestions(withStoredTicks(added ? templates : [], readFocuses()), changes);
    const ordered = inOrder(added ? keepTemplateQuestions(templates, questions, dropped()) : questions);
    writeQuestions(ordered);
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(toCustomTitles(ordered)));
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify(ownQuestionIds(ordered)));
    if (added) writeTemplateQuestions(ordered);
    // Last: when storage is full, only a label is lost.
    if (changes && (changesFocusList(changes) || Object.keys(changes.ticks).length > 0)) writeFocusChanges(ordered, changes);
  },

  async load() {
    const { questions, focuses } = localQuestionRepository.loadNow();
    return { questions, focuses };
  },

  async save(data, changes) {
    localQuestionRepository.saveNow(data, changes);
  },
};
