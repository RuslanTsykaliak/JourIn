import type { Question } from '../domain/question';

/** Where the user's Reflection Questions are kept: the browser for guests, the server for signed-in users. */
export interface QuestionRepository {
  /** The questions in order. Rejects when they could not be loaded; then nothing may be saved over them. */
  load(): Promise<Question[]>;
  /** Replaces the stored questions (and mirrors them to the old fields until the removal story). */
  save(questions: Question[]): Promise<void>;
}
