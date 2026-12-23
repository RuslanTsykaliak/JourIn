// US055: the focus switch above the first question, its hint, and what it shows.
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import { DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/question';
import { answerField, cardIds, CAREER, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));

const DEFAULT_CARDS = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];
const HINT = 'Tap ○ next to a question to choose its focus. Questions with no focus show everywhere.';

const page = () => <PromptInputSection onPromptGenerated={jest.fn()} />;
async function open() {
  const view = render(page());
  await screen.findByText(DEFAULT_QUESTION_TITLES.whatILearned);
  return view;
}
const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
const menuRows = () => within(focusSwitch('All').parentElement!).getAllByRole('button').slice(1).map(row => row.textContent);
async function createFocus(user: ReturnType<typeof userEvent.setup>, from: string, name: string) {
  await user.click(focusSwitch(from));
  await user.click(screen.getByRole('button', { name: '+ New focus' }));
  if (name) await user.type(screen.getByRole('textbox', { name: 'Focus name' }), name);
  await user.keyboard('{Enter}');
}

describe('Focus switch', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
  });

  it('The switch shows the current focus and lists All, focuses and New focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { nextStep: [JOB.id] }, open: CAREER.id });
    await open();

    const button = focusSwitch('Career Capital');
    expect(button).toHaveTextContent('◐Career Capital▾');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    // Above the first question.
    expect(button.compareDocumentPosition(screen.getByTestId('sortable-item-whatWentWell'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const rows = within(button.parentElement!).getAllByRole('button').slice(1);
    expect(rows.map(row => row.textContent)).toEqual(['All', 'Career Capital', 'Job search', '+ New focus']);
    expect(rows.map(row => row.getAttribute('aria-current'))).toEqual([null, 'true', null, null]);
    expect(cardIds()).toEqual(['whatWentWell', 'whatILearned', 'whatWouldDoDifferently']);

    await user.click(rows[2]);
    expect(focusSwitch('Job search')).toHaveFocus();
    expect(screen.queryByRole('button', { name: '+ New focus' })).not.toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
  });

  it.each(['guest', 'signed-in'] as const)('The last focus is remembered after a reload (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, focuses: [CAREER, JOB], ticks: { nextStep: [JOB.id] } });
    await open();
    await switchFocus(user, 'All', 'Career Capital');
    cleanup();

    const again = await open();
    expect(focusSwitch('Career Capital')).toBeInTheDocument();
    expect(cardIds()).not.toContain('nextStep');
    again.unmount();

    // A focus that no longer exists: All.
    localStorage.clear();
    setUpFocusPage({ mode, focuses: [CAREER], open: 'focus_gone' });
    await open();
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
  });

  it('A new user sees only All', async () => {
    const user = userEvent.setup();
    setUpFocusPage();
    await open();

    expect(focusSwitch('All')).toHaveTextContent('◐All▾');
    await user.click(focusSwitch('All'));
    expect(menuRows()).toEqual(['All', '+ New focus']);
    expect(cardIds()).toEqual(DEFAULT_CARDS);
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it('A question with no focus shows in every focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { whatWentWell: [CAREER.id], nextStep: [JOB.id] } });
    await open();

    expect(cardIds()).toEqual(DEFAULT_CARDS);
    await switchFocus(user, 'All', 'Career Capital');
    expect(cardIds()).toEqual(['whatWentWell', 'whatILearned', 'whatWouldDoDifferently']);
    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).toEqual(['whatILearned', 'whatWouldDoDifferently', 'nextStep']);
  });

  it('Switching focus keeps typed text', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { whatWentWell: [CAREER.id], nextStep: [JOB.id] }, open: CAREER.id });
    await open();
    await user.type(answerField('whatWentWell'), 'Shipped it');
    await user.type(answerField('whatILearned'), 'Closures');

    await switchFocus(user, 'Career Capital', 'Job search');
    expect(answerField('whatWentWell')).toBeNull();
    expect(answerField('whatILearned')).toHaveValue('Closures');
    await user.type(answerField('nextStep'), 'Rest');
    await switchFocus(user, 'Job search', 'All');

    expect(answerField('whatWentWell')).toHaveValue('Shipped it');
    expect(answerField('nextStep')).toHaveValue('Rest');
    await letSavesFire();
    expect(JSON.parse(localStorage.getItem('jourin_current_draft')!)).toMatchObject({ whatWentWell: 'Shipped it', whatILearned: 'Closures', nextStep: 'Rest' });
  });

  it('A duplicate or empty focus name is refused', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB] });
    await open();
    await createFocus(user, 'All', '');
    expect(screen.getByRole('alert')).toHaveTextContent('Give your focus a name.');

    const field = screen.getByRole('textbox', { name: 'Focus name' });
    for (const [text, message] of [
      ['x'.repeat(31), 'Use 30 characters or fewer.'],
      ['all', 'All is already used. Choose another name.'],
      [' JOB  search ', 'You already have a focus called Job search.'],
      ['job.search', 'You already have a focus called Job search.'],
      ['...', 'Give your focus a name.'],
    ]) {
      await user.clear(field);
      await user.type(field, text);
      await user.click(screen.getByRole('button', { name: 'Create' }));
      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(field).toHaveAccessibleDescription(message);
      expect(field).toHaveFocus();
    }
    expect(menuRows().slice(0, 3)).toEqual(['All', 'Career Capital', 'Job search']);
    expect(JSON.parse(localStorage.getItem('jourin_focuses')!).focuses).toEqual([CAREER, JOB]);
  });

  it('says so when there are already 100 focuses', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: Array.from({ length: 100 }, (_, i) => ({ id: `focus_${i}`, name: `Focus ${i}` })) });
    await open();
    await createFocus(user, 'All', 'One more');
    expect(screen.getByRole('alert')).toHaveTextContent('You can have up to 100 focuses.');
  });

  it('New focus in the switch opens the new focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage();
    await open();

    await createFocus(user, 'All', ' Career Capital ');

    expect(focusSwitch('Career Capital')).toHaveFocus();
    expect(focusSwitch('Career Capital')).toHaveAttribute('aria-expanded', 'false');
    const { focuses } = JSON.parse(localStorage.getItem('jourin_focuses')!);
    expect(focuses).toEqual([{ id: expect.stringMatching(/^focus_/), name: 'Career Capital' }]);
    expect(localStorage.getItem('jourin_open_focus:guest')).toBe(focuses[0].id);
  });

  it('A new focus shows the hint about choosing a focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage();
    await open();
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();

    await createFocus(user, 'All', 'Career Capital');

    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(focusSwitch('Career Capital')).toHaveAccessibleDescription(HINT);
    await switchFocus(user, 'Career Capital', 'All');
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it('Time Journaling and Goal show in every focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: Object.fromEntries(DEFAULT_CARDS.map(id => [id, [CAREER.id]])) });
    await open();
    const shown = () => [
      screen.queryByPlaceholderText(/^Select a time range/) !== null,
      screen.queryByPlaceholderText(/^What's your goal\?/) !== null,
    ];

    expect(shown()).toEqual([true, true]);
    await switchFocus(user, 'All', 'Career Capital');
    expect(shown()).toEqual([true, true]);
    await switchFocus(user, 'Career Capital', 'Job search'); // no question cards at all
    expect(cardIds()).toEqual([]);
    expect(shown()).toEqual([true, true]);
  });

  it("A guest's focuses are kept in the browser", async () => {
    const user = userEvent.setup();
    setUpFocusPage();
    await open();
    await createFocus(user, 'All', 'Career Capital');
    cleanup();

    await open();
    expect(focusSwitch('Career Capital')).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("a signed-in user's new focus is saved on the server, not in the browser", async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode: 'signed-in' });
    await open();
    await createFocus(user, 'All', 'Career Capital');
    await letSavesFire();

    expect(server.data.focuses.map(focus => focus.name)).toEqual(['Career Capital']);
    expect(localStorage.getItem('jourin_focuses')).toBeNull();
  });

  it('Signing in does not add guest focuses to the account yet', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER], ticks: { nextStep: [CAREER.id] }, open: CAREER.id });
    const guestFocuses = localStorage.getItem('jourin_focuses');
    const view = await open();
    expect(focusSwitch('Career Capital')).toBeInTheDocument();

    const server = setUpFocusPage({ mode: 'signed-in' });
    view.rerender(page());
    await screen.findByRole('button', { name: 'Focus: All' });
    await user.click(focusSwitch('All'));

    expect(menuRows()).toEqual(['All', '+ New focus']);
    await letSavesFire();
    expect(server.puts).toEqual([]);
    expect(server.data.focuses).toEqual([]);
    expect(localStorage.getItem('jourin_focuses')).toBe(guestFocuses);
  });

  it('the switch is hidden when the questions could not be loaded', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    setUpFocusPage({ mode: 'signed-in', focuses: [CAREER], open: CAREER.id });
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    await open();
    expect(screen.queryByRole('button', { name: /^Focus:/ })).not.toBeInTheDocument();
    cleanup();

    // A guest whose stored question list can't be read.
    setUpFocusPage({ focuses: [CAREER] });
    localStorage.removeItem('jourin_questions');
    localStorage.setItem('jourin_additional_fields', 'not json');
    await open();
    expect(screen.queryByRole('button', { name: /^Focus:/ })).not.toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
    jest.restoreAllMocks();
  });

  it('Escape, a click outside and Tab close the list', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER] });
    await open();
    const isOpen = () => focusSwitch('All').getAttribute('aria-expanded') === 'true';

    await user.click(focusSwitch('All'));
    await user.click(screen.getByRole('button', { name: '+ New focus' }));
    expect(isOpen()).toBe(true); // the clicked button is gone by now, but it was inside
    await user.keyboard('{Escape}');
    expect(isOpen()).toBe(false);
    expect(focusSwitch('All')).toHaveFocus();

    await user.click(focusSwitch('All'));
    await user.click(answerField('nextStep'));
    expect(isOpen()).toBe(false);
    expect(answerField('nextStep')).toHaveFocus();

    await user.click(focusSwitch('All'));
    await user.tab({ shift: true });
    expect(isOpen()).toBe(false);
  });
});

