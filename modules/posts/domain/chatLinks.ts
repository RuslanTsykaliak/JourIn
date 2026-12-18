// Posts domain: links that open the Post Prompt in another AI chat. No React, Next or Prisma here.

export type Chat = 'claude' | 'chatgpt' | 'gemini';

/**
 * `prefill` is missing when the chat can't take the prompt from a link, or shouldn't: claude.ai shows a
 * warning about malicious content for every prefilled link, so Claude opens empty and the user pastes.
 * ChatGPT types the prompt in but doesn't send it (checked by the founder).
 */
const CHATS: Record<Chat, { url: string; prefill?: string }> = {
  claude: { url: 'https://claude.ai/new' },
  chatgpt: { url: 'https://chatgpt.com/', prefill: 'https://chatgpt.com/?q=' },
  gemini: { url: 'https://gemini.google.com/app' },
};

/** Longer links may be refused. Counted after encoding, where one Cyrillic letter takes 6 characters. */
export const MAX_CHAT_LINK_CHARS = 6_000;

/** `prefilled` is false when the user has to paste the prompt. */
export function chatLink(chat: Chat, prompt: string): { href: string; prefilled: boolean } {
  const { url, prefill } = CHATS[chat];
  if (prefill) {
    try {
      const href = prefill + encodeURIComponent(prompt);
      if (href.length <= MAX_CHAT_LINK_CHARS) return { href, prefilled: true };
    } catch {
      // Half an emoji can't be encoded.
    }
  }
  return { href: url, prefilled: false };
}
