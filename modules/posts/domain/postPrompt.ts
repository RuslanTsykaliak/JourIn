// Posts domain: the Post Prompt, the text sent to the AI. No React, Next or Prisma here.

/** The browser checks this before asking jourIn AI, and the route checks it again. */
export const MAX_POST_PROMPT_CHARS = 30_000;

/** Counts the built prompt: what the AI really reads. */
export function isPromptTooLong(prompt: string): boolean {
  return prompt.length > MAX_POST_PROMPT_CHARS;
}
