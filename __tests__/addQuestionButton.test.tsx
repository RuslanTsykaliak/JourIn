// US046: every question card has its own add button, plus reset (default questions) or remove (extra ones).
import React from 'react';
import { render, screen, act, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import '@testing-library/jest-dom';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { emptyAnswers, DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/entry';
import { questionsReply, savedQuestions as fromPut, withoutTemplates } from './test-utils';

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
}));

jest.mock('sonner', () => ({ toast: { success: jest.fn() } }));

type Mode = 'guest' | 'signed-in';
type Questions = { customTitles: Record<string, string>; additionalFields: string[] };

const ORDER_KEY = 'jourin_dnd_order';
const START_ORDER = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep', 'customField_1'];
const ANSWERS: Record<string, string> = {
  whatWentWell: 'Shipped it',
  whatILearned: 'b',
  whatWouldDoDifferently: 'c',
  nextStep: 'd',
  customField_1: 'Ran 5k',
};

/** Four default questions plus "Exercise?", all answered. The signed-in server remembers what is posted. */
function setup(mode: Mode, renamed: Record<string, string> = {}) {
  let server: Questions = {
    customTitles: { ...(DEFAULT_QUESTION_TITLES as Record<string, string>), customField_1_title: 'Exercise?', ...renamed },
    additionalFields: ['customField_1'],
  };
  localStorage.setItem(
    'jourin_current_draft',
    JSON.stringify({ ...emptyAnswers(), ...ANSWERS, customField_1_title: 'Exercise?' })
  );
  if (mode === 'guest') {
    (useSession as jest.Mock).mockReturnValue({ data: null, status: 'unauthenticated' });
    localStorage.setItem('jourin_custom_titles', JSON.stringify(server.customTitles));
    localStorage.setItem('jourin_additional_fields', JSON.stringify(server.additionalFields));
    global.fetch = jest.fn((url: string) => Promise.reject(new Error(`Unhandled fetch for ${url}`))) as unknown as typeof fetch;
    return;
  }
  (useSession as jest.Mock).mockReturnValue({ data: { user: { id: 'user-1' } }, status: 'authenticated' });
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

const renderPage = () => render(<PromptInputSection onPromptGenerated={jest.fn()} />);
const letSavesFire = () => act(async () => {
  await new Promise(resolve => setTimeout(resolve, 600));
});

/** Let the debounced saves finish, then load the page again from what was stored. */
async function reload() {
  await letSavesFire();
  cleanup();
  renderPage();
  await screen.findByText('Exercise?');
}

const card = (id: string) => screen.getByTestId(`sortable-item-${id}`);
const answerOf = (id: string) => (document.getElementById(id) as HTMLTextAreaElement).value;
const button = (name: string) => screen.getByRole('button', { name });
const isDragging = () => screen.queryByText(/Picked up draggable item/) !== null;

async function rename(user: ReturnType<typeof userEvent.setup>, from: string, to: string) {
  await user.dblClick(screen.getByText(from));
  const input = screen.getByRole('textbox', { name: `Edit ${from}` });
  await user.clear(input);
  if (to) await user.type(input, to);
  await user.keyboard('{Enter}');
}

const items = () => screen.getAllByTestId(/^sortable-item-/);
const itemIds = () => items().map(el => el.getAttribute('data-testid')!.replace('sortable-item-', ''));

/** The questions as saved: jourin_custom_titles for guests, the last POST for signed-in users. */
function savedQuestions(mode: Mode): Questions | null {
  if (mode === 'guest') {
    return {
      customTitles: JSON.parse(localStorage.getItem('jourin_custom_titles') as string),
      additionalFields: JSON.parse(localStorage.getItem('jourin_additional_fields') as string),
    };
  }
  const posts = ((global.fetch as jest.Mock).mock.calls as [string, RequestInit?][]).filter(([, o]) => o?.method === 'PUT');
  return posts.length ? fromPut(posts[posts.length - 1][1]!.body) : null;
}

describe.each<Mode>(['guest', 'signed-in'])('Add question (%s)', mode => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    (toast.success as jest.Mock).mockClear();
    setup(mode);
  });

  afterEach(async () => {
    cleanup();
    await letSavesFire(); // before the next test
  });

  it('every question card has an add button and there is none at the bottom', async () => {
    renderPage();
    await screen.findByText('Exercise?');

    expect(itemIds()).toEqual(START_ORDER);
    const titles = [...START_ORDER.slice(0, 4).map(id => DEFAULT_QUESTION_TITLES[id]), 'Exercise?'];
    const addButtons = START_ORDER.map((id, index) => {
      const add = within(card(id)).getByRole('button', { name: `Add question below "${titles[index]}"` });
      expect(add).toBeVisible();
      return add;
    });

    // No other add button, and nothing focusable after the last card in the form.
    expect(screen.getAllByRole('button', { name: /^Add question/ })).toEqual(addButtons);
    const form = addButtons[0].closest('form')!;
    const buttons = within(form).getAllByRole('button');
    expect(buttons[buttons.length - 1]).toBe(addButtons[4]);

    // Next to reset on default questions and remove on extra ones.
    expect(screen.getAllByRole('button', { name: /^Reset question/ })).toHaveLength(4);
    expect(within(card('customField_1')).queryByRole('button', { name: /^Reset question/ })).not.toBeInTheDocument();
    expect(button('Remove question "Exercise?"')).toBeVisible();
  });

  it('adding from a card inserts the question directly below it and keeps it there after reload', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Exercise?');

    await user.click(button('Add question below "What did I learn today?"'));

    await waitFor(() => expect(items()).toHaveLength(6));
    const newId = itemIds()[2];
    const expected = ['whatWentWell', 'whatILearned', newId, 'whatWouldDoDifferently', 'nextStep', 'customField_1'];
    expect(newId).toMatch(/^customField_/);
    expect(itemIds()).toEqual(expected);
    expect(within(card(newId)).getByText('New Field')).toBeInTheDocument();
    await waitFor(() => expect(document.getElementById(newId)).toHaveFocus());
    expect(toast.success).toHaveBeenCalledWith('Question added!');
    START_ORDER.forEach(id => expect(answerOf(id)).toBe(ANSWERS[id]));

    // The new question's default title is stored and synced.
    await waitFor(() => expect(savedQuestions(mode)?.additionalFields).toEqual(['customField_1', newId]), { timeout: 2000 });
    expect(savedQuestions(mode)!.customTitles[`${newId}_title`]).toBe('New Field');

    await reload();
    expect(itemIds()).toEqual(expected);
    expect(within(card(newId)).getByText('New Field')).toBeInTheDocument();
    START_ORDER.forEach(id => expect(answerOf(id)).toBe(ANSWERS[id]));
  });

  it('resetting a renamed default question restores its title and keeps the answer', async () => {
    setup(mode, { whatWentWell: 'Wins today', nextStep: 'Tomorrow' });
    const confirmSpy = jest.spyOn(window, 'confirm');
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Wins today');

    await user.click(button('Reset question "Wins today"'));

    const expectReset = () => {
      expect(within(card('whatWentWell')).getByText('What went well today?')).toBeInTheDocument();
      expect(screen.queryByText('Wins today')).not.toBeInTheDocument();
      expect(screen.getByText('Tomorrow')).toBeInTheDocument(); // other titles stay
      START_ORDER.forEach(id => expect(answerOf(id)).toBe(ANSWERS[id]));
      expect(itemIds()).toEqual(START_ORDER);
    };
    expectReset();
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
    expect(toast.success).not.toHaveBeenCalled();

    await reload();
    expectReset();
    expect(savedQuestions(mode)!.customTitles.whatWentWell).toBe('What went well today?');
  });

  it('reset is available only when the default title was changed', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Exercise?');

    const reset = within(card('whatWentWell')).getByRole('button', { name: 'Reset question "What went well today?"' });
    expect(reset).toBeVisible();
    expect(reset).toHaveAttribute('aria-disabled', 'true');
    expect(reset).not.toHaveAttribute('disabled'); // must stay focusable

    await rename(user, 'What went well today?', 'Wins today');
    expect(reset).toHaveAttribute('aria-disabled', 'false');
    expect(reset).toHaveAccessibleName('Reset question "Wins today"');

    await rename(user, 'Wins today', '');
    expect(reset).toBeVisible();
    expect(reset).toHaveAttribute('aria-disabled', 'false');
    expect(reset).toHaveAccessibleName('Reset question');
    expect(within(card('whatWentWell')).getByRole('button', { name: 'Add question below' })).toBeVisible();

    await user.click(reset);
    expect(reset).toHaveAttribute('aria-disabled', 'true');
    expect(within(card('whatWentWell')).getByText('What went well today?')).toBeInTheDocument();
  });

  it('the Add question and remove buttons never submit the form', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);
    const remove = await screen.findByRole('button', { name: 'Remove question "Exercise?"' });
    const add = screen.getByRole('button', { name: 'Add question below "Exercise?"' });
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

  it('double-clicking add puts both questions below the card and focuses the second', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Exercise?');

    await user.dblClick(button('Add question below "What went well today?"'));

    await waitFor(() => expect(items()).toHaveLength(7));
    const [first, newest, older, ...rest] = itemIds();
    expect([first, ...rest]).toEqual(START_ORDER);
    // Newest first: the list of extra questions keeps the order they were added in.
    await waitFor(() => expect(savedQuestions(mode)?.additionalFields).toEqual(['customField_1', older, newest]), { timeout: 2000 });
    await waitFor(() => expect(document.getElementById(newest)).toHaveFocus());
  });
});

describe('Question card buttons', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
    (toast.success as jest.Mock).mockClear();
    setup('guest');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    cleanup();
    await letSavesFire();
  });

  it('the card buttons work with the keyboard and never submit or drag', async () => {
    setup('guest', { whatWentWell: 'Wins today', whatILearned: 'Lessons' });
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Wins today');
    const onSubmit = jest.fn((event: Event) => event.preventDefault());
    button('Add question below "Exercise?"').closest('form')!.addEventListener('submit', onSubmit);

    // Reset with Enter on one card and Space on the next. Focus stays on the button.
    for (const [id, key] of [['whatWentWell', '{Enter}'], ['whatILearned', ' ']]) {
      act(() => document.getElementById(id)!.focus());
      await user.tab();
      const reset = within(card(id)).getByRole('button', { name: /^Reset question/ });
      expect(reset).toHaveFocus();
      await user.keyboard(key);
      expect(within(card(id)).getByText(DEFAULT_QUESTION_TITLES[id])).toBeInTheDocument();
      expect(reset).toHaveAttribute('aria-disabled', 'true');
      expect(reset).toHaveFocus();
      await user.keyboard(key); // unavailable now: nothing happens
      expect(reset).toHaveFocus();
      await user.tab();
      expect(within(card(id)).getByRole('button', { name: /^Add question below/ })).toHaveFocus();
    }
    expect(itemIds()).toEqual(START_ORDER);

    // Remove asks first, as before; then Tab goes to add.
    act(() => document.getElementById('customField_1')!.focus());
    await user.tab();
    expect(button('Remove question "Exercise?"')).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(itemIds()).toEqual(START_ORDER);

    // Each key press on add makes exactly one question below the card.
    for (const key of ['{Enter}', ' ']) {
      const before = itemIds();
      act(() => button('Add question below "Exercise?"').focus());
      await user.keyboard(key);
      expect(itemIds()).toHaveLength(before.length + 1);
      expect(itemIds().slice(0, 5)).toEqual(START_ORDER);
      expect(document.getElementById(itemIds()[5])).toHaveFocus();
    }

    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(isDragging()).toBe(false);
  });

  it('hovering or focusing a card button shows a short hint', async () => {
    renderPage();
    await screen.findByText('Exercise?');

    const expected: [string, string][] = [
      ['Add question below "What went well today?"', 'Add question'],
      ['Reset question "What went well today?"', 'Reset question'], // unavailable, and still explained
      ['Remove question "Exercise?"', 'Remove question'],
    ];
    for (const [name, text] of expected) {
      const control = button(name); // the long accessible name is unchanged
      const hint = within(control).getByText(text);
      expect(hint).toHaveAttribute('aria-hidden', 'true');
      // jsdom has no CSS: hidden by default, shown by hover or keyboard focus on this button only.
      expect(control).toHaveClass('group/action');
      expect(hint).toHaveClass(
        'invisible', 'group-hover/action:visible', 'group-focus-visible/action:visible',
        'pointer-events-none', 'absolute', 'bottom-full', 'right-0'
      );
      expect(control).not.toHaveAttribute('title'); // never two tooltips
    }
  });

  it('reset wins when it is clicked while the title is being edited', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.dblClick(await screen.findByText('What went well today?'));
    const input = screen.getByRole('textbox', { name: 'Edit What went well today?' });
    await user.clear(input);
    await user.type(input, 'Half a ti');

    await user.click(within(card('whatWentWell')).getByRole('button', { name: /^Reset question/ }));

    expect(within(card('whatWentWell')).getByText('What went well today?')).toBeInTheDocument();
    expect(savedQuestions('guest')!.customTitles.whatWentWell).toBe('What went well today?');
  });

  it.each([
    ['corrupt', '[oops'],
    ['not a list', '{}'],
  ])('a saved order that is %s shows the normal order and add still works', async (_name, stored) => {
    localStorage.setItem(ORDER_KEY, stored);
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Exercise?');
    expect(itemIds()).toEqual(START_ORDER);

    await user.click(button('Add question below "What went well today?"'));
    expect(itemIds()).toEqual(['whatWentWell', expect.stringMatching(/^customField_/), ...START_ORDER.slice(1)]);
  });

  it('duplicate ids in the saved order show each question once', async () => {
    localStorage.setItem(ORDER_KEY, JSON.stringify(['nextStep', 'nextStep', 'whatWentWell']));
    renderPage();
    await screen.findByText('Exercise?');
    expect(itemIds()).toEqual(['nextStep', 'whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'customField_1']);
  });

  it('adding after a saved reorder inserts below the card and keeps ids that are not on screen', async () => {
    const saved = ['nextStep', 'customField_account', 'customField_1', 'whatWentWell', 'whatILearned', 'whatWouldDoDifferently'];
    localStorage.setItem(ORDER_KEY, JSON.stringify(saved));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Exercise?');

    await user.click(button('Add question below "Exercise?"'));

    const newId = itemIds()[2];
    expect(itemIds()).toEqual(['nextStep', 'customField_1', newId, 'whatWentWell', 'whatILearned', 'whatWouldDoDifferently']);
    expect(JSON.parse(localStorage.getItem(ORDER_KEY)!)).toEqual([
      'nextStep', 'customField_account', 'customField_1', newId, 'whatWentWell', 'whatILearned', 'whatWouldDoDifferently',
    ]);
  });

  it('a failed order write does not block adding a question', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Exercise?');
    const original = localStorage.setItem;
    const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === ORDER_KEY) throw new Error('QuotaExceededError');
      original(key, value);
    });

    await user.click(button('Add question below "What went well today?"'));
    expect(setItem).toHaveBeenCalledWith(ORDER_KEY, expect.any(String));
    expect(items()).toHaveLength(6);
    expect(screen.getByText('New Field')).toBeInTheDocument();
  });
});
