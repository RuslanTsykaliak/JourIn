// US054: the page reads and writes Reflection Questions in their own shape; nothing the user sees changes.
import React from 'react';
import { render, screen, fireEvent, act, cleanup, waitFor } from '@testing-library/react';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import { emptyAnswers } from '@/modules/reflection/domain/entry';
import { DEFAULT_QUESTION_TITLES, questionsFromLegacy, withTitle } from '@/modules/reflection/domain/question';
import { questionsReply, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

const QUESTIONS_KEY = 'jourin_questions';
const TITLES_KEY = 'jourin_custom_titles';
const FIELDS_KEY = 'jourin_additional_fields';
const ORDER_KEY = 'jourin_dnd_order';

const titles = { ...DEFAULT_QUESTION_TITLES, whatILearned: 'Lessons', customField_1_title: 'Exercise?', customField_2_title: 'Reading?' };
const page = () => render(<PromptInputSection onPromptGenerated={jest.fn()} />);
const cardIds = () =>
  screen.getAllByTestId(/^sortable-item-/).map(el => el.getAttribute('data-testid')!.replace('sortable-item-', ''));
const waitPastDebounce = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 700));
  });

describe('Questions in their own shape', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
  });

  afterEach(async () => {
    cleanup();
    await waitPastDebounce();
  });

  it("A guest's questions move to the new shape on first load", async () => {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    global.fetch = jest.fn((url: string) => Promise.reject(new Error(`Unhandled fetch for ${url}`))) as unknown as typeof fetch;
    localStorage.setItem(TITLES_KEY, JSON.stringify(titles));
    localStorage.setItem(FIELDS_KEY, JSON.stringify(['customField_1', 'customField_2']));
    const order = ['customField_2', 'whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep', 'customField_1'];
    localStorage.setItem(ORDER_KEY, JSON.stringify(order));
    localStorage.setItem('jourin_current_draft', JSON.stringify(emptyAnswers()));
    const oldKeys = [stored(TITLES_KEY), stored(FIELDS_KEY), stored(ORDER_KEY)];

    const first = page();

    expect(await screen.findByText('Exercise?')).toBeInTheDocument();
    expect(screen.getByText('Reading?')).toBeInTheDocument();
    expect(screen.getByText('Lessons')).toBeInTheDocument();
    expect(cardIds()).toEqual(order);
    expect(JSON.parse(stored(QUESTIONS_KEY) as string)).toEqual({
      v: 1,
      questions: questionsFromLegacy(titles, ['customField_1', 'customField_2']),
    });
    expect([stored(TITLES_KEY), stored(FIELDS_KEY), stored(ORDER_KEY)]).toEqual(oldKeys);
    first.unmount();

    // Second load: same questions, nothing written.
    const moved = stored(QUESTIONS_KEY);
    page();
    expect(await screen.findByText('Exercise?')).toBeInTheDocument();
    expect(cardIds()).toEqual(order);
    await waitPastDebounce();
    expect(stored(QUESTIONS_KEY)).toBe(moved);
    expect([stored(TITLES_KEY), stored(FIELDS_KEY), stored(ORDER_KEY)]).toEqual(oldKeys);
  });

  it('a guest edit is saved in the new shape and mirrored to the old keys', async () => {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    localStorage.setItem(TITLES_KEY, JSON.stringify(titles));
    localStorage.setItem(FIELDS_KEY, JSON.stringify(['customField_1', 'customField_2']));
    page();

    fireEvent.doubleClick(await screen.findByText('Lessons'));
    const input = screen.getByDisplayValue('Lessons');
    fireEvent.change(input, { target: { value: 'What I learned' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('What I learned')).toBeInTheDocument();
    const expected = withTitle(questionsFromLegacy(titles, ['customField_1', 'customField_2']), 'whatILearned', 'What I learned');
    expect(JSON.parse(stored(QUESTIONS_KEY) as string).questions).toEqual(expected);
    expect(JSON.parse(stored(TITLES_KEY) as string)).toEqual({ ...titles, whatILearned: 'What I learned' });
    expect(JSON.parse(stored(FIELDS_KEY) as string)).toEqual(['customField_1', 'customField_2']);
  });

  it('a signed-in edit is saved as the whole question list, once', async () => {
    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
    const fetchMock = jest.fn((url: string, options?: RequestInit) => {
      if (url === '/api/questions' && options?.method === 'PUT') return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
      if (url === '/api/questions') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve(questionsReply({ customTitles: titles, additionalFields: ['customField_1'] })) });
      }
      return Promise.reject(new Error(`Unhandled fetch for ${url}`));
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    page();

    fireEvent.doubleClick(await screen.findByText('Lessons'));
    const input = screen.getByDisplayValue('Lessons');
    fireEvent.change(input, { target: { value: 'What I learned' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    const puts = () => (fetchMock.mock.calls as [string, RequestInit?][]).filter(([, o]) => o?.method === 'PUT');
    await waitFor(() => expect(puts()).toHaveLength(1), { timeout: 2000 });
    expect(JSON.parse(puts()[0][1]!.body as string)).toEqual({
      questions: withTitle(questionsFromLegacy(titles, ['customField_1']), 'whatILearned', 'What I learned'),
      expectedUserId: 'user-1',
    });
    // Signed-in questions never go to the browser's question keys.
    expect(stored(QUESTIONS_KEY)).toBeNull();
    expect(stored(TITLES_KEY)).toBeNull();
  });
});

function stored(key: string) {
  return localStorage.getItem(key);
}
