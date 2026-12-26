// US055: the focus switch above the first question, and what a focus shows.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import { answerField, cardIds, CAREER, EMPTY_FOCUS_MESSAGE, focusIcon, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));

const DEFAULT_CARDS = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];
/** Career Capital has two questions, Job search has one, and whatWouldDoDifferently has no focus. */
const TICKS = { whatWentWell: [CAREER.id], whatILearned: [CAREER.id], nextStep: [JOB.id] };
const timeField = () => screen.getByPlaceholderText(/^Select a time range/);
const goalField = () => screen.getByPlaceholderText(/^What's your goal\?/);

const page = () => <PromptInputSection onPromptGenerated={jest.fn()} />;
async function open() {
  const view = render(page());
  // The cards, or the message of an empty focus.
  await waitFor(() => expect(cardIds().length > 0 || screen.queryByText(EMPTY_FOCUS_MESSAGE) !== null).toBe(true));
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
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: TICKS, open: CAREER.id });
    await open();

    const button = focusSwitch('Career Capital');
    expect(button).toHaveTextContent('◐Career Capital▾');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    // Above the first question.
    expect(button.compareDocumentPosition(screen.getByTestId('sortable-item-whatWentWell'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const rows = within(button.parentElement!).getAllByRole('button').slice(1);
    expect(rows.map(row => row.textContent)).toEqual(['All', 'Career Capital', 'Job search', 'No focus', '+ New focus', 'Edit focus list']);
    expect(rows.map(row => row.getAttribute('aria-current'))).toEqual([null, 'true', null, null, null, null]);
    expect(cardIds()).toEqual(['whatWentWell', 'whatILearned']);

    await user.click(rows[2]);
    expect(focusSwitch('Job search')).toHaveFocus();
    expect(screen.queryByRole('button', { name: '+ New focus' })).not.toBeInTheDocument();
    expect(cardIds()).toEqual(['nextStep']);
  });

  it.each(['guest', 'signed-in'] as const)('The last focus is remembered after a reload (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, focuses: [CAREER, JOB], ticks: TICKS });
    await open();
    await switchFocus(user, 'All', 'Career Capital');
    cleanup();

    const again = await open();
    expect(focusSwitch('Career Capital')).toBeInTheDocument();
    expect(cardIds()).toEqual(['whatWentWell', 'whatILearned']);
    again.unmount();

    // A focus that no longer exists: All.
    localStorage.clear();
    setUpFocusPage({ mode, focuses: [CAREER], open: 'focus_gone' });
    await open();
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
  });

  it.each(['guest', 'signed-in'] as const)('An open focus shows only its own questions (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, focuses: [CAREER, JOB], ticks: { ...TICKS, whatILearned: [CAREER.id, JOB.id] } });
    await open();

    expect(cardIds()).toEqual(DEFAULT_CARDS);
    await switchFocus(user, 'All', 'Career Capital');
    expect(cardIds()).toEqual(['whatWentWell', 'whatILearned']);
    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).toEqual(['whatILearned', 'nextStep']);
    await switchFocus(user, 'Job search', 'All');
    expect(cardIds()).toEqual(DEFAULT_CARDS);
  });

  it('A question with no focus does not show in a focus', async () => {
    const user = userEvent.setup();
    // Two ways to have no focus: never in one, or only in one that does not exist.
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { ...TICKS, whatILearned: ['focus_gone'] }, open: CAREER.id });
    await open();

    expect(cardIds()).toEqual(['whatWentWell']);
    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).toEqual(['nextStep']);
    await switchFocus(user, 'Job search', 'All');
    expect(cardIds()).toEqual(DEFAULT_CARDS);
    for (const id of ['whatILearned', 'whatWouldDoDifferently']) {
      expect(focusIcon(id)).toHaveAccessibleName(/\(No focus\)$/);
    }
  });

  it('Switching focus keeps typed text', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { ...TICKS, whatILearned: [CAREER.id, JOB.id] }, open: CAREER.id });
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

  it('A focus cannot be called No focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER] });
    await open();
    await createFocus(user, 'All', 'No focus');
    const field = screen.getByRole('textbox', { name: 'Focus name' });
    for (const text of ['No focus', 'nofocus', 'No.Focus']) {
      await user.clear(field);
      await user.type(field, text);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Create' }));
      expect(screen.getByRole('alert')).toHaveTextContent('“No focus” is already used. Choose another name.');
    }
    expect(JSON.parse(localStorage.getItem('jourin_focuses')!).focuses).toEqual([CAREER]);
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

  it('A new focus says how to add questions', async () => {
    const user = userEvent.setup();
    setUpFocusPage();
    await open();
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();

    await createFocus(user, 'All', 'Career Capital');

    expect(cardIds()).toEqual([]);
    expect(screen.getByText(EMPTY_FOCUS_MESSAGE)).toBeInTheDocument();
    // The keyboard is on the switch, so screen readers read the message with it.
    expect(focusSwitch('Career Capital')).toHaveFocus();
    expect(focusSwitch('Career Capital')).toHaveAccessibleDescription(EMPTY_FOCUS_MESSAGE);
    await switchFocus(user, 'Career Capital', 'All');
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();
    expect(focusSwitch('All')).not.toHaveAttribute('aria-describedby');
  });

  it('Time Journaling and Goal show only in All', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: TICKS });
    await open();
    expect(timeField()).toBeVisible();
    expect(goalField()).toBeVisible();
    await user.type(timeField(), 'Standup');
    await user.type(goalField(), 'Find a job');
    // Times that are picked but not inserted yet.
    const [start, end] = screen.getAllByRole('combobox');
    fireEvent.change(end, { target: { value: '11:30 pm' } });
    fireEvent.change(start, { target: { value: '9:15 am' } });

    // In a focus with questions, and in one opened from there.
    await switchFocus(user, 'All', 'Career Capital');
    expect(timeField()).not.toBeVisible();
    expect(goalField()).not.toBeVisible();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await switchFocus(user, 'Career Capital', 'Job search');
    expect(timeField()).not.toBeVisible();
    expect(goalField()).not.toBeVisible();

    await switchFocus(user, 'Job search', 'All');
    expect(timeField()).toBeVisible();
    expect(timeField()).toHaveValue('Standup');
    expect(goalField()).toBeVisible();
    expect(goalField()).toHaveValue('Find a job');
    expect(screen.getAllByRole('combobox').map(select => (select as HTMLSelectElement).value)).toEqual(['9:15 am', '11:30 pm']);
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

  it('the switch is gone and nothing is hidden when the questions could not be loaded', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    setUpFocusPage({ mode: 'signed-in', focuses: [CAREER], open: CAREER.id });
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    const expectAll = () => {
      expect(screen.queryByRole('button', { name: /^Focus:/ })).not.toBeInTheDocument();
      expect(cardIds()).toEqual(DEFAULT_CARDS);
      expect(timeField()).toBeVisible();
      expect(goalField()).toBeVisible();
    };
    await open();
    expectAll();
    cleanup();

    // A guest whose stored question list can't be read.
    setUpFocusPage({ focuses: [CAREER], open: CAREER.id });
    localStorage.removeItem('jourin_questions');
    localStorage.setItem('jourin_additional_fields', 'not json');
    await open();
    expectAll();
    jest.restoreAllMocks();
  });

  describe('The whole list is in view when it opens', () => {
    const HEIGHT = 680;
    const scrolls: unknown[] = [];
    /** jsdom has no layout: the button is at `top`, and its open list (380px high) right under it. */
    function placeButtonAt(top: number) {
      scrolls.length = 0;
      window.innerHeight = HEIGHT;
      jest.spyOn(window, 'scrollBy').mockImplementation(options => void scrolls.push(options));
      jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const isList = this.id !== '' && document.querySelector('[aria-expanded="true"]')?.getAttribute('aria-controls') === this.id;
        const [from, to] = isList ? [top + 48, top + 428] : [top, top + 44];
        return { top: from, bottom: to, left: 0, right: 0, x: 0, y: from, width: 0, height: to - from, toJSON: () => ({}) };
      });
    }
    const height = window.innerHeight;
    afterEach(() => {
      window.innerHeight = height;
      jest.restoreAllMocks();
    });

    it.each([['the switch', () => focusSwitch('All')], ['the icon of a question', () => focusIcon('nextStep')]] as const)(
      'only as far as needed, and the keyboard stays (%s)',
      async (_name, button) => {
        const user = userEvent.setup();
        setUpFocusPage({ focuses: [CAREER, JOB] });
        await open();

        placeButtonAt(100); // it fits
        await user.click(button());
        expect(scrolls).toEqual([]);
        await user.click(button());

        placeButtonAt(600);
        await user.click(button());
        expect(scrolls).toEqual([{ top: 600 + 428 + 16 - HEIGHT, behavior: 'instant' }]);
        expect(button()).toHaveFocus();
        await user.click(button()); // closing moves nothing
        expect(scrolls).toHaveLength(1);

        // A window too low for the list: the button stays in view.
        placeButtonAt(150);
        window.innerHeight = 300;
        await user.click(button());
        expect(scrolls).toEqual([{ top: 150 - 16, behavior: 'instant' }]);
      }
    );
  });

  describe('The page can move when a list opens, so the second click of a double-click lands elsewhere', () => {
    /** A mouse click; `detail` counts the quick clicks, as browsers do. False: our code cancelled it. */
    const click = (element: Element, detail: number) => {
      const pressed = fireEvent.mouseDown(element, { detail });
      fireEvent.mouseUp(element, { detail });
      return fireEvent.click(element, { detail }) && pressed;
    };

    it('beside the list, it does not close it or move the keyboard', async () => {
      setUpFocusPage({ focuses: [CAREER, JOB] });
      await open();
      click(focusSwitch('All'), 1);
      expect(click(answerField('whatWentWell'), 2)).toBe(false); // cancelled, so the browser moves no keyboard
      expect(focusSwitch('All')).toHaveAttribute('aria-expanded', 'true');
      click(answerField('whatWentWell'), 1);
      expect(focusSwitch('All')).toHaveAttribute('aria-expanded', 'false');
    });

    it('on the button itself, it closes the list as before', async () => {
      setUpFocusPage({ focuses: [CAREER, JOB] });
      await open();
      click(focusSwitch('All'), 1);
      click(focusSwitch('All'), 2);
      expect(focusSwitch('All')).toHaveAttribute('aria-expanded', 'false');
    });

    it('it opens no focus, and the next click does', async () => {
      const user = userEvent.setup();
      setUpFocusPage({ focuses: [CAREER, JOB], ticks: TICKS });
      await open();
      const row = () => screen.getByRole('button', { name: 'Job search' });

      click(focusSwitch('All'), 1);
      expect(click(row(), 2)).toBe(false);
      expect(click(row(), 3)).toBe(false);
      expect(focusSwitch('All')).toHaveAttribute('aria-expanded', 'true');
      click(row(), 1);
      expect(focusSwitch('Job search')).toHaveAttribute('aria-expanded', 'false');

      // The keyboard has no double-click.
      act(() => focusSwitch('Job search').focus());
      await user.keyboard('{Enter}');
      await user.tab();
      await user.keyboard('{Enter}');
      expect(focusSwitch('All')).toBeInTheDocument();
    });

    it('it ticks no focus, and quick ticking works', async () => {
      const user = userEvent.setup();
      setUpFocusPage({ focuses: [CAREER, JOB] });
      await open();
      const box = () => screen.getByRole('checkbox', { name: 'Job search' });

      click(focusIcon('nextStep'), 1);
      click(box().closest('label')!, 2);
      expect(box()).not.toBeChecked();

      for (const [detail, ticked] of [[1, true], [2, false], [3, true]] as const) {
        click(box().closest('label')!, detail);
        expect(box().matches(':checked')).toBe(ticked);
      }
      act(() => box().focus());
      await user.keyboard(' ');
      expect(box()).not.toBeChecked();
    });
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

