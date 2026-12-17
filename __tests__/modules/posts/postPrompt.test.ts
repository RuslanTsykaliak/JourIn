import { isPromptTooLong, MAX_POST_PROMPT_CHARS } from '@/modules/posts/domain/postPrompt';

it('a Post Prompt of exactly 30,000 characters still fits', () => {
  expect(MAX_POST_PROMPT_CHARS).toBe(30_000);
  expect(isPromptTooLong('a'.repeat(30_000))).toBe(false);
  expect(isPromptTooLong('a'.repeat(30_001))).toBe(true);
});
