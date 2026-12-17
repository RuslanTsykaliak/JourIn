// Posts domain: the Post Prompt, the text sent to the AI. No React, Next or Prisma here.

/** The browser checks this before asking jourIn AI; the route stops building the prompt there. */
export const MAX_POST_PROMPT_CHARS = 30_000;

/** Counts the built prompt: what the AI really reads. */
export function isPromptTooLong(prompt: string): boolean {
  return prompt.length > MAX_POST_PROMPT_CHARS;
}

/** Building stopped, because the prompt would pass the limit. `builtChars`: how much was built by then. */
export class PromptTooLongError extends Error {
  constructor(readonly builtChars: number) {
    super('The Post Prompt is too long');
    this.name = 'PromptTooLongError';
  }
}
