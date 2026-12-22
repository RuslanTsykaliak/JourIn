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
  /** The user's questions in order (derived from the old fields while not moved), or null for no such user. Never writes. */
  load(userId: string): Promise<Question[] | null>;
  /** Writes the questions and mirrors them to the old fields, in one update of the user's document. */
  save(userId: string, questions: Question[]): Promise<Question[]>;
  /** Every user, one at a time. */
  users(): AsyncIterable<StoredQuestionsUser>;
  /** Writes the questions only if the user has none yet. False when the user was already moved. */
  moveUser(userId: string, questions: Question[]): Promise<boolean>;
  /** Empties every user's questions, so the old fields are read again. Returns how many users changed. */
  undoAll(): Promise<number>;
}
