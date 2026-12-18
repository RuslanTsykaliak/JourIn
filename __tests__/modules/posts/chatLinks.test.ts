import { chatLink, type Chat } from '@/modules/posts/domain/chatLinks';

const PREFILLS: [Chat, string, string][] = [['chatgpt', 'https://chatgpt.com/', 'https://chatgpt.com/?q=']];

describe('chatLink', () => {
  it.each(PREFILLS)('%s opens with the prompt filled in', (chat, _plain, start) => {
    const { href, prefilled } = chatLink(chat, 'Wins & "more" = 100%?\n#життя');
    expect(prefilled).toBe(true);
    expect(href.startsWith(start)).toBe(true);
    expect(new URL(href).searchParams.get('q')).toBe('Wins & "more" = 100%?\n#життя');
  });

  it.each<[Chat, string]>([
    ['claude', 'https://claude.ai/new'], // claude.ai warns about every prefilled link
    ['gemini', 'https://gemini.google.com/app'],
  ])('%s opens without the prompt', (chat, href) => {
    expect(chatLink(chat, 'Hi')).toEqual({ href, prefilled: false });
  });

  it.each(PREFILLS)('%s: a link over 6,000 characters opens without the prompt', (chat, plain, start) => {
    const fits = 'a'.repeat(6000 - start.length);
    expect(chatLink(chat, fits).href).toHaveLength(6000);
    expect(chatLink(chat, `${fits}a`)).toEqual({ href: plain, prefilled: false });
  });

  it('the length counts after encoding', () => {
    expect(chatLink('chatgpt', 'ж'.repeat(990)).prefilled).toBe(true); // 6 characters each
    expect(chatLink('chatgpt', 'ж'.repeat(1000)).prefilled).toBe(false);
  });

  it('half an emoji opens the chat without the prompt', () => {
    expect(chatLink('chatgpt', 'Broken \ud83d')).toEqual({ href: 'https://chatgpt.com/', prefilled: false });
  });
});
