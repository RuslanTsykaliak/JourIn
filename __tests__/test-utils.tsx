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
