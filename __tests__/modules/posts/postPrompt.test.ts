import { isPromptTooLong, isTooLongForAi, MAX_POST_PROMPT_CHARS } from '@/modules/posts/domain/postPrompt';

it('a Post Prompt of exactly 30,000 characters still fits', () => {
  expect(MAX_POST_PROMPT_CHARS).toBe(30_000);
  expect(isPromptTooLong('a'.repeat(30_000))).toBe(false);
  expect(isPromptTooLong('a'.repeat(30_001))).toBe(true);
});

it('a field the route would refuse makes the reflection too long, even when the template leaves it out', () => {
  expect(isTooLongForAi('Short prompt', ['a'.repeat(30_000), 'b'])).toBe(false);
  expect(isTooLongForAi('Short prompt', ['b', 'a'.repeat(30_001)])).toBe(true);
  expect(isTooLongForAi('a'.repeat(30_001), [])).toBe(true);
});
