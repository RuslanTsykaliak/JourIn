// US033: "Add question" is always visible after the last question.
import React from 'react';
import { render, screen, act, cleanup, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { emptyAnswers, DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/entry';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

jest.mock('sonner', () => ({ toast: { success: jest.fn() } }));

type Mode = 'guest' | 'signed-in';

function setup(mode: Mode) {
  const titles = { ...DEFAULT_QUESTION_TITLES, customField_1_title: 'Exercise?' };
  const fields = ['customField_1'];
  localStorage.setItem(
    'jourin_current_draft',
    JSON.stringify({
      ...emptyAnswers(),
      whatWentWell: 'a',
      whatILearned: 'b',
      whatWouldDoDifferently: 'c',
      nextStep: 'd',
      customField_1: 'Ran 5k',
      customField_1_title: 'Exercise?',
    })
  );
  if (mode === 'guest') {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    localStorage.setItem('jourin_custom_titles', JSON.stringify(titles));
    localStorage.setItem('jourin_additional_fields', JSON.stringify(fields));
    global.fetch = jest.fn((url: string) => Promise.reject(new Error(`Unhandled fetch for ${url}`))) as unknown as typeof fetch;
    return;
  }
  (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
  global.fetch = jest.fn((url: string, options?: RequestInit) => {
    if (url === '/api/custom-titles' && options?.method === 'POST') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }
    if (url === '/api/custom-titles') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ customTitles: titles, additionalFields: fields }) });
    }
    return Promise.reject(new Error(`Unhandled fetch for ${url}`));
  }) as unknown as typeof fetch;
}

const items = () => screen.getAllByTestId(/^sortable-item-/);
const itemIds = () => items().map(el => el.getAttribute('data-testid')!.replace('sortable-item-', ''));

/** The questions as saved: jourin_custom_titles for guests, the last POST for signed-in users. */
function savedQuestions(mode: Mode): { customTitles: Record<string, string>; additionalFields: string[] } | null {
  if (mode === 'guest') {
    return {
      customTitles: JSON.parse(localStorage.getItem('jourin_custom_titles') as string),
      additionalFields: JSON.parse(localStorage.getItem('jourin_additional_fields') as string),
    };
  }
  const posts = ((global.fetch as jest.Mock).mock.calls as [string, RequestInit?][]).filter(([, o]) => o?.method === 'POST');
  return posts.length ? JSON.parse(posts[posts.length - 1][1]!.body as string) : null;
}

describe.each<Mode>(['guest', 'signed-in'])('Add question (%s)', mode => {
  beforeEach(() => {
    localStorage.clear();
    (toast.success as jest.Mock).mockClear();
    setup(mode);
  });

  afterEach(async () => {
    cleanup();
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 600)); // let debounced saves fire before the next test
    });
  });

  it('the Add question button is visible after the last question', async () => {
    const user = userEvent.setup();
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);

    // Every question has text, and nothing is hovered.
    const remove = await screen.findByRole('button', { name: 'Remove question "Exercise?"' });
    const button = screen.getByRole('button', { name: 'Add question' });
    expect(button).toBeVisible();
    expect(button).toHaveTextContent('Add question');
    const last = items()[items().length - 1];
    expect(last.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    items().forEach(item => expect(button.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING).toBeFalsy());

    // Reachable with Tab right after the last question's remove button.
    remove.focus();
    await user.tab();
    expect(button).toHaveFocus();

    // The old hover-only "+" is gone.
    fireEvent.mouseEnter(items()[0]);
    expect(screen.queryByText('+', { selector: 'button' })).not.toBeInTheDocument();
  });

  it('Add question adds a question at the end and focuses it', async () => {
    const user = userEvent.setup();
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);

    await user.click(await screen.findByRole('button', { name: 'Add question' }));

    await waitFor(() => expect(items()).toHaveLength(6));
    const newId = itemIds()[5];
    expect(newId).toMatch(/^customField_/);
    expect(itemIds().slice(0, 5)).toEqual(['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep', 'customField_1']);
    await waitFor(() => expect(document.getElementById(newId)).toHaveFocus());
    expect(toast.success).toHaveBeenCalledWith('Question added!');

    // The new question's default title is stored and synced.
    await waitFor(() => expect(savedQuestions(mode)?.additionalFields).toEqual(['customField_1', newId]), { timeout: 2000 });
    expect(savedQuestions(mode)!.customTitles[`${newId}_title`]).toBe('New Field');
  });

  it('the Add question and remove buttons never submit the form', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);
    const remove = await screen.findByRole('button', { name: 'Remove question "Exercise?"' });
    const add = screen.getByRole('button', { name: 'Add question' });
    // Both buttons sit inside the questions <form>; a submit would reload the page and lose pending saves.
    expect(remove).toHaveAttribute('type', 'button');
    expect(add).toHaveAttribute('type', 'button');

    const form = add.closest('form')!;
    expect(remove.closest('form')).toBe(form);
    const onSubmit = jest.fn((event: Event) => event.preventDefault());
    form.addEventListener('submit', onSubmit);
    try {
      fireEvent.click(remove);
      fireEvent.click(add);
      await act(async () => {});
      expect(onSubmit).not.toHaveBeenCalled();
    } finally {
      form.removeEventListener('submit', onSubmit);
      (window.confirm as jest.Mock).mockRestore();
    }
  });

  it('clicking Add question twice adds two questions and focuses the second', async () => {
    const user = userEvent.setup();
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);

    const button = await screen.findByRole('button', { name: 'Add question' });
    await user.dblClick(button);

    await waitFor(() => expect(items()).toHaveLength(7));
    await waitFor(() => expect(document.getElementById(itemIds()[6])).toHaveFocus());
  });
});
