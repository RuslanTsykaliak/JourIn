import type { FocusChanges, QuestionsAndFocuses } from '../domain/focus';

/** Where the user's Reflection Questions and Focuses are kept: the browser for guests, the server for signed-in users. */
export interface QuestionRepository {
  /** The questions in order. Rejects when they could not be loaded; then nothing may be saved over them. */
  load(): Promise<QuestionsAndFocuses>;
  /**
   * Replaces the stored questions (and mirrors them to the old fields until the removal story). Stored focuses
   * and ticks change only by `changes`, so a page that was open for a while never undoes newer ones.
   * `expectedUserId`: the account the questions were loaded for. The save is refused when another one is signed in.
   */
  save(data: QuestionsAndFocuses, changes: FocusChanges | null, expectedUserId?: string): Promise<void>;
}
