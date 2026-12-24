import type { FocusChanges, QuestionsAndFocuses } from '../domain/focus.ts';
import type { Question } from '../domain/question.ts';

/** A user as the move script reads it: the new list (maybe missing or empty) and the old fields. */
export type StoredQuestionsUser = {
  id: string;
  questions: Question[] | null | undefined;
  customTitles: unknown;
  additionalFields: unknown;
};

/** Server-side storage of every user's questions, used by the questions route and the move script. */
export interface QuestionStore {
  /**
   * The user's focuses, and their questions in order (derived from the old fields while not moved), or null for
   * no such user. The first load adds the Templates and stores them; later loads write nothing.
   */
  load(userId: string): Promise<QuestionsAndFocuses | null>;
  /**
   * Writes the questions and mirrors them to the old fields, in one update of the user's document. The stored
   * focuses and ticks stay, except for what `changes` asks for. Returns what is stored now.
   */
  save(userId: string, questions: Question[], changes?: FocusChanges): Promise<QuestionsAndFocuses>;
  /** Every user, one at a time. */
  users(): AsyncIterable<StoredQuestionsUser>;
  /** Writes the questions only if the user has none yet. False when the user was already moved. */
  moveUser(userId: string, questions: Question[]): Promise<boolean>;
}
