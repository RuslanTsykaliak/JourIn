import {
  inOrder,
  isMoved,
  ownQuestionIds,
  questionsFromLegacy,
  toCustomTitles,
  type Question,
} from '../domain/question';
import type { QuestionRepository } from '../ports/QuestionRepository';

/** A guest's questions in the new shape. */
export const QUESTIONS_KEY = 'jourin_questions';
/** The old guest keys: read once for the move, then kept in step (mirror) until the removal story. */
export const LEGACY_TITLES_KEY = 'jourin_custom_titles';
export const LEGACY_FIELDS_KEY = 'jourin_additional_fields';

type StoredQuestions = { v: 1; questions: Question[] };

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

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
  const stored: StoredQuestions = { v: 1, questions };
  localStorage.setItem(QUESTIONS_KEY, JSON.stringify(stored));
}

/** Guest storage that also answers synchronously, so the page can show a guest's questions in the first render pass. */
export type BrowserQuestionRepository = QuestionRepository & {
  loadNow(): Question[];
  saveNow(questions: Question[]): void;
};

/**
 * Guest storage in this browser. The first load moves the old keys into `jourin_questions` with the same
 * titles and order; a later load only reads. Loading never changes the old keys. Call only after hydration.
 */
export const localQuestionRepository: BrowserQuestionRepository = {
  loadNow() {
    const stored = readQuestions();
    if (stored) return stored;
    const moved = questionsFromLegacy(readJson(LEGACY_TITLES_KEY), readJson(LEGACY_FIELDS_KEY));
    try {
      writeQuestions(moved);
    } catch (error) {
      // Storage full or blocked: the questions still show; the move is tried again on the next load.
      console.error('Failed to move the questions to the new shape', error);
    }
    return moved;
  },

  saveNow(questions) {
    const ordered = inOrder(questions);
    writeQuestions(ordered);
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(toCustomTitles(ordered)));
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify(ownQuestionIds(ordered)));
  },

  async load() {
    return localQuestionRepository.loadNow();
  },

  async save(questions) {
    localQuestionRepository.saveNow(questions);
  },
};
