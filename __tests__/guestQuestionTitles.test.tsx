// US030: a guest's question titles survive any number of reloads; loading never changes stored titles.
import React from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import type { CustomTitles, JournalEntries } from '../app/types';
import { emptyAnswers, DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/entry';
import { questionsReply, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

const TITLES_KEY = 'jourin_custom_titles';
const FIELDS_KEY = 'jourin_additional_fields';
const DRAFT_KEY = 'jourin_current_draft';

const waitPastDebounce = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 700));
  });

function asGuest(titles: CustomTitles, fields: string | string[], draft: JournalEntries) {
  (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
  localStorage.setItem(TITLES_KEY, JSON.stringify(titles));
  localStorage.setItem(FIELDS_KEY, typeof fields === 'string' ? fields : JSON.stringify(fields));
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  global.fetch = jest.fn((url: string) => Promise.reject(new Error(`Unhandled fetch for ${url}`))) as unknown as typeof fetch;
}

const page = () => render(<PromptInputSection onPromptGenerated={jest.fn()} />);

describe('Guest question titles', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
  });

  afterEach(async () => {
    // Debounced saves outlive unmount; let them fire before the next test.
    cleanup();
    await waitPastDebounce();
  });

  it("a guest's renamed question keeps its title after two reloads", async () => {
    asGuest({ ...DEFAULT_QUESTION_TITLES, customField_1_title: 'New Field' }, ['customField_1'], {
      ...emptyAnswers(),
      customField_1_title: 'New Field',
    });

    const first = page();
    fireEvent.doubleClick(await screen.findByText('New Field'));
    const input = screen.getByDisplayValue('New Field');
    fireEvent.change(input, { target: { value: 'Exercise?' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('Exercise?')).toBeInTheDocument();
    first.unmount(); // reload before the 500 ms draft save

    const second = page();
    expect(await screen.findByText('Exercise?')).toBeInTheDocument();
    second.unmount();

    page();
    expect(await screen.findByText('Exercise?')).toBeInTheDocument();
    expect(screen.queryByText('New Field')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(TITLES_KEY) as string).customField_1_title).toBe('Exercise?');
  });

  describe('loading the page does not change stored question titles', () => {
    const stored = { ...DEFAULT_QUESTION_TITLES, customField_1_title: 'Exercise?', customField_old_title: 'Old question?' };
    const draft = { ...emptyAnswers(), customField_1_title: 'Exercise?' };

    it('loading the page does not change stored question titles (guest)', async () => {
      asGuest(stored, ['customField_1'], draft);
      const before = localStorage.getItem(TITLES_KEY);

      page();
      expect(await screen.findByText('Exercise?')).toBeInTheDocument();
      await waitPastDebounce();

      expect(localStorage.getItem(TITLES_KEY)).toBe(before);
    });

    it('loading the page does not change stored question titles (guest, unreadable question list)', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      asGuest(stored, 'not json', draft);
      const before = localStorage.getItem(TITLES_KEY);

      page();
      expect(await screen.findByText('What went well today?')).toBeInTheDocument();
      await waitPastDebounce();

      expect(localStorage.getItem(TITLES_KEY)).toBe(before);
    });

    it('loading the page does not change stored question titles (signed-in)', async () => {
      (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
      const fetchMock = jest.fn((url: string, options?: RequestInit) => {
        if (url === '/api/questions' && options?.method === 'PUT') {
          return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
        }
        if (url === '/api/questions') {
          return Promise.resolve({
            ok: true,
            json: () => Promise.resolve(questionsReply({ customTitles: stored, additionalFields: ['customField_1'] })),
          });
        }
        return Promise.reject(new Error(`Unhandled fetch for ${url}`));
      });
      global.fetch = fetchMock as unknown as typeof fetch;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));

      page();
      expect(await screen.findByText('Exercise?')).toBeInTheDocument();
      await waitPastDebounce();

      // US054: loading only reads. The questions were really loaded, and nothing was written back.
      expect(fetchMock).toHaveBeenCalledWith('/api/questions');
      const writes = (fetchMock.mock.calls as [string, RequestInit?][]).filter(([, o]) => o?.method);
      expect(writes).toEqual([]);
    });
  });

  it('removing a guest question still deletes only its title', async () => {
    const titles = { ...DEFAULT_QUESTION_TITLES, customField_1_title: 'Exercise?', customField_2_title: 'Reading?' };
    asGuest(titles, ['customField_1', 'customField_2'], {
      ...emptyAnswers(),
      customField_1_title: 'Exercise?',
      customField_2_title: 'Reading?',
    });

    page();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove question "Exercise?"' }));
    await act(async () => {});

    const { customField_1_title: _removed, ...rest } = titles; // eslint-disable-line @typescript-eslint/no-unused-vars
    expect(JSON.parse(localStorage.getItem(TITLES_KEY) as string)).toEqual(rest);
    expect(screen.getByText('Reading?')).toBeInTheDocument();
  });
});
