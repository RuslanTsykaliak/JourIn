// US023: a removed question never blocks submit or leaks into an entry, for guests and signed-in users.
import React from 'react';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import type { CustomTitles, JournalEntries } from '../app/types';
import { emptyAnswers } from '@/modules/reflection/domain/entry';
import { questionsReply, savedQuestions as fromPut, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

jest.mock('sonner', () => ({ toast: { success: jest.fn() } }));

const WENT_WELL = 'Reflect on your achievements and positive experiences...';
const DRAFT_KEY = 'jourin_current_draft';

type Mode = 'guest' | 'signed-in';

interface Questions {
  customTitles: CustomTitles;
  additionalFields: string[];
}

/** Where each mode keeps its questions: the browser for guests, the server for signed-in users. */
function storeQuestions(mode: Mode, questions: Questions) {
  if (mode === 'guest') {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    localStorage.setItem('jourin_custom_titles', JSON.stringify(questions.customTitles));
    localStorage.setItem('jourin_additional_fields', JSON.stringify(questions.additionalFields));
    global.fetch = jest.fn((url: string) => Promise.reject(new Error(`Unhandled fetch for ${url}`))) as unknown as typeof fetch;
    return;
  }
  (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
  let server = questions;
  global.fetch = jest.fn((url: string, options?: RequestInit) => {
    if (url === '/api/questions' && options?.method === 'PUT') {
      server = fromPut(options.body);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }
    if (url === '/api/questions') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(questionsReply(server)) });
    }
    return Promise.reject(new Error(`Unhandled fetch for ${url}`));
  }) as unknown as typeof fetch;
}

const storeDraft = (draft: JournalEntries) => localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));

describe.each<Mode>(['guest', 'signed-in'])('Removed questions (%s)', mode => {
  let onPromptGenerated: jest.Mock;
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    onPromptGenerated = jest.fn().mockResolvedValue({ ok: true, entry: {} });
    alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
  });

  afterEach(async () => {
    alertSpy.mockRestore();
    // The component's 500 ms draft and server saves outlive unmount; let them fire now so they can't
    // write into the next test's localStorage or fetch mock.
    cleanup();
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 600));
    });
  });

  const submit = async () => {
    fireEvent.change(await screen.findByPlaceholderText(WENT_WELL), { target: { value: 'Shipped the fix' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));
  };

  it('a removed question does not block submit', async () => {
    // The answer of a question removed (here or on another device) is still in the stored draft, without a title.
    storeQuestions(mode, { customTitles: {}, additionalFields: [] });
    storeDraft({ ...emptyAnswers(), customField_old: 'Last text field removal' });

    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
    await submit();

    await waitFor(() => expect(onPromptGenerated).toHaveBeenCalledTimes(1));
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('a removed question is not in the saved entry or the Post Prompt', async () => {
    storeQuestions(mode, { customTitles: { customField_old_title: 'Stale question?' }, additionalFields: [] });
    storeDraft({ ...emptyAnswers(), customField_old: 'Stale answer', customField_old_title: 'Stale question?' });

    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
    await submit();

    await waitFor(() => expect(onPromptGenerated).toHaveBeenCalledTimes(1));
    const [prompt, entry, titles] = onPromptGenerated.mock.calls[0];
    expect(prompt).toContain('Shipped the fix');
    expect(prompt).not.toContain('Stale answer');
    expect(prompt).not.toContain('Stale question?');
    expect(entry).not.toHaveProperty('customField_old');
    expect(entry).not.toHaveProperty('customField_old_title');
    expect(titles).not.toHaveProperty('customField_old');
    expect(titles).not.toHaveProperty('customField_old_title');
  });

  it('a removed question stays removed after reload', async () => {
    // Removed on another device/tab: the question list no longer has it, the local draft still does.
    storeQuestions(mode, { customTitles: { customField_1_title: 'Exercise?' }, additionalFields: ['customField_1'] });
    storeDraft({
      ...emptyAnswers(),
      customField_1_title: 'Exercise?',
      customField_old: 'Text in the removed question',
    });

    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    expect(await screen.findByText('Exercise?')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Text in the removed question')).not.toBeInTheDocument();

    await submit();
    await waitFor(() => expect(onPromptGenerated).toHaveBeenCalledTimes(1));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(onPromptGenerated.mock.calls[0][1]).not.toHaveProperty('customField_old');
  });

  it('reload right after removing a question keeps it removed', async () => {
    storeQuestions(mode, { customTitles: { customField_1_title: 'Exercise?' }, additionalFields: ['customField_1'] });
    storeDraft({ ...emptyAnswers(), customField_1: '', customField_1_title: 'Exercise?' });

    const first = render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
    const posts = () => ((global.fetch as jest.Mock).mock.calls as [string, RequestInit?][]).filter(([, o]) => o?.method === 'PUT');
    const removeButton = await screen.findByRole('button', { name: 'Remove question "Exercise?"' });
    const postsBefore = posts().length; // a slow test run may already have sent the initial save
    fireEvent.click(removeButton);
    await act(async () => {}); // let the remove commit, but no debounce timer runs

    // Reload now: anything still waiting in a debounce timer would be lost.
    // These checks run synchronously, before any 500 ms debounce timer could fire.
    first.unmount();
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) as string);
    expect(draft).not.toHaveProperty('customField_1_title');
    if (mode === 'signed-in') {
      expect(posts()).toHaveLength(postsBefore + 1);
      const saved = fromPut(posts()[postsBefore][1]!.body);
      expect(saved.additionalFields).toEqual([]);
      expect(saved.customTitles).not.toHaveProperty('customField_1_title');
      // One remove is one save: no second save follows once the debounce time has passed.
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 700));
      });
      expect(posts()).toHaveLength(postsBefore + 1);
    } else {
      expect(JSON.parse(localStorage.getItem('jourin_custom_titles') as string)).not.toHaveProperty('customField_1_title');
    }

    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
    expect(await screen.findByText('What went well today?')).toBeInTheDocument();
    expect(screen.queryByText('Exercise?')).not.toBeInTheDocument();
  });

  it('a new, never-renamed question counts as having a title', async () => {
    storeQuestions(mode, { customTitles: {}, additionalFields: [] });
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add question below "What went well today?"' }));
    expect(await screen.findByText('New Field')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Description'), { target: { value: 'Ran 5k' } });
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    await waitFor(() => expect(onPromptGenerated).toHaveBeenCalledTimes(1));
    expect(alertSpy).not.toHaveBeenCalled();
    const [prompt, , titles] = onPromptGenerated.mock.calls[0];
    expect(prompt).toContain('New Field: Ran 5k');
    expect(Object.values(titles)).toContain('New Field');
  });

  it("a new question's default title is saved with the questions", async () => {
    storeQuestions(mode, { customTitles: {}, additionalFields: [] });
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add question below "What went well today?"' }));
    expect(await screen.findByText('New Field')).toBeInTheDocument();

    const savedQuestions = (): Questions | null => {
      if (mode === 'guest') {
        return {
          customTitles: JSON.parse(localStorage.getItem('jourin_custom_titles') as string),
          additionalFields: JSON.parse(localStorage.getItem('jourin_additional_fields') as string),
        };
      }
      const posts = ((global.fetch as jest.Mock).mock.calls as [string, RequestInit?][]).filter(([, o]) => o?.method === 'PUT');
      return posts.length ? fromPut(posts[posts.length - 1][1]!.body) : null;
    };
    await waitFor(() => expect(savedQuestions()?.additionalFields).toHaveLength(1), { timeout: 2000 });
    const { customTitles, additionalFields } = savedQuestions()!;
    expect(customTitles[`${additionalFields[0]}_title`]).toBe('New Field');
  });

  it('a question whose title was cleared still asks for a title', async () => {
    storeQuestions(mode, { customTitles: { customField_1_title: '' }, additionalFields: ['customField_1'] });
    storeDraft({ ...emptyAnswers(), customField_1: 'Ran 5k', customField_1_title: '' });

    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
    // The cleared title shows the placeholder, matching what validation sees.
    expect(await screen.findByText('Write your question')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));

    expect(alertSpy).toHaveBeenCalledWith(
      'One of your questions has no title. Double-click "Write your question" above your answer to name it.'
    );
    expect(onPromptGenerated).not.toHaveBeenCalled();
  });

  // US029: remove a question that has text, after a confirmation.
  describe('removing a question that has text', () => {
    const CONFIRM = 'Delete this question and its answer?';
    let confirmSpy: jest.SpyInstance;
    const posts = () =>
      ((global.fetch as jest.Mock).mock.calls as [string, RequestInit?][]).filter(([, o]) => o?.method === 'PUT');
    const storedDraft = () => JSON.parse(localStorage.getItem(DRAFT_KEY) as string);

    const setupQuestion = (answer: string) => {
      storeQuestions(mode, { customTitles: { customField_1_title: 'Exercise?' }, additionalFields: ['customField_1'] });
      storeDraft({ ...emptyAnswers(), customField_1: answer, customField_1_title: 'Exercise?' });
    };
    const removeButton = async () => {
      return screen.findByRole('button', { name: 'Remove question "Exercise?"' });
    };

    afterEach(() => confirmSpy.mockRestore());

    it('removing a question with text asks for confirmation and deletes it on confirm', async () => {
      confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
      setupQuestion('Ran 5k');
      const first = render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
      expect(await screen.findByDisplayValue('Ran 5k')).toBeInTheDocument();

      const button = await removeButton();
      const postsBefore = posts().length;
      fireEvent.click(button);
      await act(async () => {});

      expect(confirmSpy).toHaveBeenCalledWith(CONFIRM);
      expect(screen.queryByText('Exercise?')).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue('Ran 5k')).not.toBeInTheDocument();
      expect(storedDraft()).not.toHaveProperty('customField_1');
      expect(storedDraft()).not.toHaveProperty('customField_1_title');
      if (mode === 'signed-in') {
        expect(posts()).toHaveLength(postsBefore + 1);
        const saved = fromPut(posts()[postsBefore][1]!.body);
        expect(saved.additionalFields).toEqual([]);
        expect(saved.customTitles).not.toHaveProperty('customField_1_title');
      } else {
        expect(JSON.parse(localStorage.getItem('jourin_additional_fields') as string)).toEqual([]);
      }

      // Reload: still gone, and never in the next entry or Post Prompt.
      first.unmount();
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
      await submit();
      await waitFor(() => expect(onPromptGenerated).toHaveBeenCalledTimes(1));
      expect(screen.queryByText('Exercise?')).not.toBeInTheDocument();
      const [prompt, entry, titles] = onPromptGenerated.mock.calls[0];
      expect(prompt).not.toContain('Ran 5k');
      expect(prompt).not.toContain('Exercise?');
      expect(entry).not.toHaveProperty('customField_1');
      expect(titles).not.toHaveProperty('customField_1_title');
    });

    it('cancelling the confirmation keeps the question and its answer', async () => {
      confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
      setupQuestion('Ran 5k');
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
      expect(await screen.findByDisplayValue('Ran 5k')).toBeInTheDocument();
      const order = JSON.stringify(['customField_1', 'whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep']);
      localStorage.setItem('jourin_dnd_order', order);
      const draftBefore = localStorage.getItem(DRAFT_KEY);
      const postsBefore = posts().length;
      (toast.success as jest.Mock).mockClear();
      const guestTitlesBefore = localStorage.getItem('jourin_custom_titles');

      fireEvent.click(await removeButton());
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 700)); // past every debounce
      });

      expect(confirmSpy).toHaveBeenCalledWith(CONFIRM);
      expect(screen.getByText('Exercise?')).toBeInTheDocument();
      expect(screen.getByDisplayValue('Ran 5k')).toBeInTheDocument();
      expect(localStorage.getItem(DRAFT_KEY)).toBe(draftBefore);
      expect(localStorage.getItem('jourin_dnd_order')).toBe(order);
      expect(toast.success).not.toHaveBeenCalledWith('Question removed!');
      if (mode === 'signed-in') {
        // At most the initial save after loading, which still has the question and its title.
        posts().slice(postsBefore).forEach(([, o]) => {
          const saved = fromPut(o!.body);
          expect(saved.additionalFields).toEqual(['customField_1']);
          expect(saved.customTitles.customField_1_title).toBe('Exercise?');
        });
      } else {
        expect(JSON.parse(localStorage.getItem('jourin_additional_fields') as string)).toEqual(['customField_1']);
        expect(localStorage.getItem('jourin_custom_titles')).toBe(guestTitlesBefore);
        expect(JSON.parse(localStorage.getItem('jourin_custom_titles') as string).customField_1_title).toBe('Exercise?');
      }
    });

    it('removing an empty question needs no confirmation', async () => {
      confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
      setupQuestion('');
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

      fireEvent.click(await removeButton());
      await act(async () => {});

      expect(confirmSpy).not.toHaveBeenCalled();
      expect(screen.queryByText('Exercise?')).not.toBeInTheDocument();
      expect(storedDraft()).not.toHaveProperty('customField_1_title');
    });

    it('a question removed while the entry is saving does not come back', async () => {
      confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
      let resolveSave!: (value: { ok: boolean; entry: object }) => void;
      onPromptGenerated.mockReturnValue(new Promise(r => (resolveSave = r)));
      setupQuestion('Ran 5k');
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
      expect(await screen.findByDisplayValue('Ran 5k')).toBeInTheDocument();

      await submit();
      const button = screen.getByRole('button', { name: /^generate post$/i });
      expect(button).toBeDisabled();
      fireEvent.click(await removeButton());
      resolveSave({ ok: true, entry: {} });

      // The save finished once the submitted answer was cleared.
      await waitFor(() => expect(screen.getByPlaceholderText(WENT_WELL)).toHaveValue(''));
      expect(screen.queryByText('Exercise?')).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue('Ran 5k')).not.toBeInTheDocument();
      expect(storedDraft()).not.toHaveProperty('customField_1');
    });

    it('a double click on remove saves the question list once', async () => {
      confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
      setupQuestion('Ran 5k');
      render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);

      const button = await removeButton();
      const postsBefore = posts().length;
      fireEvent.click(button);
      fireEvent.click(button);
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 700));
      });

      expect(confirmSpy).toHaveBeenCalledTimes(1);
      if (mode === 'signed-in') expect(posts()).toHaveLength(postsBefore + 1);
    });
  });
});

describe('Removed questions when the question list could not be loaded (signed-in)', () => {
  it('keeps every answer in the draft when the server questions failed to load', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.clear();
    withoutTemplates();
    (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
    global.fetch = jest.fn(() => Promise.reject(new TypeError('Failed to fetch'))) as unknown as typeof fetch;
    storeDraft({ ...emptyAnswers(), customField_1: 'Not on screen, but not lost', customField_1_title: 'Exercise?' });

    const onPromptGenerated = jest.fn().mockResolvedValue({ ok: true, entry: {} });
    render(<PromptInputSection onPromptGenerated={onPromptGenerated} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load your questions/i);
    fireEvent.change(await screen.findByPlaceholderText(WENT_WELL), { target: { value: 'typing' } });

    await waitFor(
      () => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) as string).whatWentWell).toBe('typing'),
      { timeout: 2000 }
    );
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) as string).customField_1).toBe('Not on screen, but not lost');

    // Submitting saves only what is on screen; the hidden answer stays in the draft.
    fireEvent.click(screen.getByRole('button', { name: /^generate post$/i }));
    await waitFor(() => expect(onPromptGenerated).toHaveBeenCalledTimes(1));
    const [prompt, entry, titles] = onPromptGenerated.mock.calls[0];
    expect(prompt).toContain('typing');
    expect(prompt).not.toContain('Not on screen, but not lost');
    expect(entry).not.toHaveProperty('customField_1');
    expect(titles).not.toHaveProperty('customField_1');
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DRAFT_KEY) as string).whatWentWell).toBe(''));
    expect(JSON.parse(localStorage.getItem(DRAFT_KEY) as string).customField_1).toBe('Not on screen, but not lost');
  });
});

// US054 (QA B1): an old guest question list that can't be read is never pruned against or saved over.
describe('Removed questions when the guest question list could not be read', () => {
  it("keeps every answer in the draft when the guest question list can't be read", async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.clear();
    withoutTemplates();
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    global.fetch = jest.fn((url: string) => Promise.reject(new Error(`Unhandled fetch for ${url}`))) as unknown as typeof fetch;
    localStorage.setItem('jourin_custom_titles', JSON.stringify({ whatWentWell: 'Wins today', customField_1_title: 'Exercise?' }));
    localStorage.setItem('jourin_additional_fields', 'not json');
    storeDraft({ ...emptyAnswers(), customField_1: 'MY PRECIOUS ANSWER', customField_1_title: 'Exercise?' });
    const oldKeys = () => [localStorage.getItem('jourin_custom_titles'), localStorage.getItem('jourin_additional_fields')];
    const before = oldKeys();

    render(<PromptInputSection onPromptGenerated={jest.fn()} />);
    fireEvent.change(await screen.findByPlaceholderText(WENT_WELL), { target: { value: 'typing' } });
    // An edit to a question title is not written over the unreadable list either.
    fireEvent.doubleClick(screen.getByText('Wins today'));
    const input = screen.getByDisplayValue('Wins today');
    fireEvent.change(input, { target: { value: 'Renamed' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 700)); // past every debounce
    });

    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) as string);
    expect(draft.whatWentWell).toBe('typing');
    expect(draft.customField_1).toBe('MY PRECIOUS ANSWER');
    expect(oldKeys()).toEqual(before);
    expect(localStorage.getItem('jourin_questions')).toBeNull();
  });
});
