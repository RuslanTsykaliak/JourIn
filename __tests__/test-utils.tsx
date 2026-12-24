import React, { ReactElement } from 'react';
import { render, RenderOptions } from '@testing-library/react';
import { SessionProvider } from 'next-auth/react';

const AllTheProviders = ({ children }: { children: React.ReactNode }) => {
  return (
    <SessionProvider session={{
      expires: '1',
      user: { email: 'test@example.com', id: 'test-user-id', name: 'Test User' }
    }}>
      {children}
    </SessionProvider>
  );
};

const customRender = (
  ui: ReactElement,
  options?: Omit<RenderOptions, 'wrapper'>,
) => render(ui, { wrapper: AllTheProviders, ...options });

export * from '@testing-library/react';
export { customRender as render };
// US054: signed-in questions load from GET /api/questions and save with PUT /api/questions.
import { ownQuestionIds, questionsFromLegacy, toCustomTitles } from '@/modules/reflection/domain/question';

/** Questions written in the old shape (titles + Own Question ids). */
export type LegacyQuestions = { customTitles?: unknown; additionalFields?: unknown };

/** The GET /api/questions reply for questions given in the old shape. */
export const questionsReply = (legacy: LegacyQuestions = {}) => ({
  questions: questionsFromLegacy(legacy.customTitles ?? null, legacy.additionalFields ?? null),
});

/** A PUT /api/questions body, read back in the old shape so a test can check titles and Own Question ids. */
export function savedQuestions(body: BodyInit | null | undefined): { customTitles: Record<string, string>; additionalFields: string[] } {
  const { questions } = JSON.parse(body as string);
  return { customTitles: toCustomTitles(questions), additionalFields: ownQuestionIds(questions) };
}

// US055: a page with focuses, for a guest (in the browser) or a signed-in user (a small fake server).
import { useSession } from 'next-auth/react';
import { addTemplates } from '@/modules/reflection/domain/templates';
import { screen as page } from '@testing-library/react';
import { applyFocusChanges, type Focus, type QuestionsAndFocuses } from '@/modules/reflection/domain/focus';

export const CAREER: Focus = { id: 'focus_1', name: 'Career Capital' };
export const JOB: Focus = { id: 'focus_2', name: 'Job search' };

/**
 * A guest who already got the ready-made focuses and has none of them left: only the questions of the test, and
 * the page opens in All. Call it before the page loads.
 */
export const withoutTemplates = () => localStorage.setItem('jourin_templates', JSON.stringify({ v: 1, questions: [] }));

type FocusPage = {
  mode?: 'guest' | 'signed-in';
  focuses?: Focus[];
  /** Question id → focus ids. */
  ticks?: Record<string, string[]>;
  titles?: Record<string, string>;
  /** Own Question ids. */
  own?: string[];
  /** What is remembered: a focus id, or null for a user who never chose a view. Default: All. */
  open?: string | null;
  draft?: Record<string, string>;
  /** The next load adds the ready-made focuses. Default: they were added already, and none are left. */
  templates?: 'not-yet';
};
export type SentEntry = Record<string, unknown> & { id: string; timestamp: number; focus?: string };

/** Puts the data in place. The test file mocks `next-auth/react` with `useSession: jest.fn()`. */
export function setUpFocusPage({ mode = 'guest', focuses = [], ticks = {}, titles = {}, own = [], open = '#all', draft, templates }: FocusPage = {}) {
  const questions = questionsFromLegacy(titles, own);
  let addsTemplates = templates === 'not-yet';
  const server: { data: QuestionsAndFocuses; entries: SentEntry[]; puts: Record<string, unknown>[]; aiBodies: string[] } = {
    data: { questions: questions.map(q => ({ ...q, focuses: ticks[q.id] ?? [] })), focuses },
    entries: [],
    puts: [],
    aiBodies: [],
  };
  if (draft) localStorage.setItem('jourin_current_draft', JSON.stringify(draft));
  if (open) localStorage.setItem(`jourin_open_focus:${mode === 'guest' ? 'guest' : 'user:user-1'}`, open);

  if (mode === 'guest') {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    localStorage.setItem('jourin_questions', JSON.stringify({ v: 1, questions }));
    if (!templates) withoutTemplates();
    if (focuses.length > 0) localStorage.setItem('jourin_focuses', JSON.stringify({ v: 1, focuses, ticks }));
  } else {
    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
  }
  const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
  global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
    const body = options?.body ? JSON.parse(options.body as string) : null;
    if (url === '/api/questions') {
      if (options?.method === 'PUT') {
        server.puts.push(body);
        server.data = applyFocusChanges(server.data, body.questions, body.focusChanges);
      }
      if (addsTemplates) server.data = addTemplates(server.data); // like the first GET
      addsTemplates = false;
      return reply(server.data);
    }
    if (url === '/api/journal' && options?.method === 'POST') {
      server.entries.push(body);
      return reply({ ...body, createdAt: new Date(body.timestamp).toISOString() }, 201);
    }
    if (url === '/api/journal') return reply([]);
    if (url === '/api/streak') return reply({ streak: 1 });
    if (url === '/api/generate/db') {
      server.aiBodies.push(options!.body as string);
      return reply({ post: 'An AI post' });
    }
    return reply({});
  }) as unknown as typeof fetch;
  return server;
}

export const cardIds = () =>
  page.queryAllByTestId(/^sortable-item-/).map(card => card.getAttribute('data-testid')!.replace('sortable-item-', ''));
/** The focus switch, found by the name screen readers get. */
export const focusSwitch = (name: string) => page.getByRole('button', { name: `Focus: ${name}` });
export const focusIcon = (questionId: string) => document.getElementById(`focus-of-${questionId}`) as HTMLButtonElement;
/** What an empty focus says, word for word (US055 rule 22). */
export const EMPTY_FOCUS_MESSAGE = 'No questions in this focus yet. To add one you already have, go to All and tap ○ next to it.';
export const answerField = (questionId: string) => document.getElementById(questionId) as HTMLTextAreaElement;

type User = { click: (element: Element) => Promise<void> };
export async function switchFocus(user: User, from: string, to: string) {
  await user.click(focusSwitch(from));
  await user.click(page.getByRole('button', { name: to }));
}
