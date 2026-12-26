// US058: the No focus view, which shows only the questions without a focus.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import { answerField, cardIds, CAREER, EMPTY_FOCUS_MESSAGE, focusIcon, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));

const DEFAULT_CARDS = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];
const focuses = [CAREER, JOB];
/** whatILearned and whatWouldDoDifferently have no focus. */
const TICKS = { whatWentWell: [CAREER.id], nextStep: [JOB.id] };
/** Only nextStep has no focus. */
const ONE_LEFT = { whatWentWell: [CAREER.id], whatILearned: [CAREER.id], whatWouldDoDifferently: [CAREER.id] };
type User = ReturnType<typeof userEvent.setup>;

const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
async function open() {
  render(<PromptInputSection onPromptGenerated={jest.fn()} />);
  await screen.findByRole('button', { name: /^Focus:/ });
  await waitFor(() => expect(cardIds().length > 0 || screen.queryByText(EMPTY_FOCUS_MESSAGE) !== null).toBe(true));
}
async function reload() {
  await letSavesFire();
  cleanup();
  await open();
}
async function rowsOf(user: User, name: string) {
  await user.click(focusSwitch(name));
  const rows = within(focusSwitch(name).parentElement!).getAllByRole('button').slice(1);
  return rows;
}
const listOf = async (user: User, name: string) => (await rowsOf(user, name)).map(row => row.textContent);
async function tick(user: User, questionId: string, name: string) {
  await user.click(focusIcon(questionId));
  await user.click(screen.getByRole('checkbox', { name }));
}

/** jsdom has no layout: puts the element with this id (and the open list, if given) at these heights. A scroll moves them. */
function placeAt(places: { id: string; top: number; bottom: number }[], list?: { top: number; bottom: number }) {
  let scrolled = 0;
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const inList = this.id !== '' && this.id === focusSwitchButton()?.getAttribute('aria-controls');
    const placed = (inList && list) || places.find(({ id }) => id === this.id);
    const place = placed ? { top: placed.top - scrolled, bottom: placed.bottom - scrolled } : { top: 0, bottom: 0 };
    return { ...place, left: 0, right: 0, x: 0, y: place.top, width: 0, height: place.bottom - place.top, toJSON: () => ({}) };
  });
  return jest.spyOn(window, 'scrollBy').mockImplementation(options => { scrolled += (options as ScrollToOptions).top!; });
}
const focusSwitchButton = () => document.getElementById('focus-switch');
const scrolledBy = (scrollBy: jest.SpyInstance) => scrollBy.mock.calls.map(([options]) => options);

describe('No focus view', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
    jest.restoreAllMocks();
  });

  it("No focus comes after All and the user's focuses, above New focus", async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS });
    await open();
    expect(await listOf(user, 'All')).toEqual(['All', 'Career Capital', 'Job search', 'No focus', '+ New focus', 'Edit focus list']);
  });

  it.each(['guest', 'signed-in'] as const)('No focus shows only questions without a focus (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, focuses, ticks: { ...TICKS, customField_1: [JOB.id] }, own: ['customField_1', 'customField_2'] });
    await open();
    await switchFocus(user, 'All', 'No focus');
    expect(cardIds()).toEqual(['whatILearned', 'whatWouldDoDifferently', 'customField_2']);
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();
  });

  it('Time Journaling and Goal are hidden in No focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS });
    await open();
    const fields = [screen.getByPlaceholderText(/^Select a time range/), screen.getByPlaceholderText(/^What's your goal/)];
    fields.forEach(field => expect(field).toBeVisible());
    await switchFocus(user, 'All', 'No focus');
    fields.forEach(field => expect(field).not.toBeVisible());
    await switchFocus(user, 'No focus', 'All');
    fields.forEach(field => expect(field).toBeVisible());
  });

  it('No focus is not listed when the user has no focuses', async () => {
    const user = userEvent.setup();
    setUpFocusPage();
    await open();
    expect(await listOf(user, 'All')).toEqual(['All', '+ New focus']);
  });

  it('No focus is not listed when every question has a focus', async () => {
    const user = userEvent.setup();
    // Time Journaling has none, and doesn't count.
    setUpFocusPage({ focuses, ticks: { ...ONE_LEFT, nextStep: [JOB.id] } });
    await open();
    expect(await listOf(user, 'All')).toEqual(['All', 'Career Capital', 'Job search', '+ New focus', 'Edit focus list']);
  });

  it('A question added in No focus stays without a focus', async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS });
    await open();
    await switchFocus(user, 'All', 'No focus');

    await user.click(screen.getByRole('button', { name: 'Add question below "What did I learn today?"' }));

    await waitFor(() => expect(cardIds()).toHaveLength(3));
    const newId = cardIds()[1];
    await waitFor(() => expect(document.getElementById(newId)).toHaveFocus());
    await letSavesFire();
    expect(server.data.questions.find(q => q.id === newId)?.focuses).toEqual([]);
    expect(focusSwitch('No focus')).toBeInTheDocument();
  });

  it('A question given a focus leaves No focus when the menu closes and keeps its text', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await user.type(answerField('whatILearned'), 'Closures');

    await tick(user, 'whatILearned', 'Career Capital');
    expect(cardIds()).toEqual(['whatILearned', 'whatWouldDoDifferently']); // still here while the menu is open
    await user.keyboard('{Escape}');

    expect(cardIds()).toEqual(['whatWouldDoDifferently']);
    expect(focusIcon('whatWouldDoDifferently')).toHaveFocus();
    await switchFocus(user, 'No focus', 'Career Capital');
    expect(answerField('whatILearned')).toHaveValue('Closures');
  });

  it.each([
    ['one of two', TICKS, ['whatILearned', 'whatWouldDoDifferently']],
    ['the last one', { ...TICKS, whatWouldDoDifferently: [JOB.id] }, ['whatILearned']],
  ])('A question unticked before the menu closes stays in No focus (%s)', async (_case, ticks, cards) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks });
    await open();
    await switchFocus(user, 'All', 'No focus');

    await tick(user, 'whatILearned', 'Career Capital');
    await user.click(screen.getByRole('checkbox', { name: 'Career Capital' }));
    await user.keyboard('{Escape}');

    expect(focusSwitch('No focus')).toBeInTheDocument();
    expect(cardIds()).toEqual(cards);
    expect(focusIcon('whatILearned')).toHaveFocus();
  });

  it('Giving the last question a focus opens All', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');

    await tick(user, 'nextStep', 'Job search');
    expect(focusSwitch('No focus')).toBeInTheDocument();
    expect(cardIds()).toEqual(['nextStep']);
    await user.keyboard('{Escape}');

    expect(focusSwitch('All')).toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
  });

  it('Removing the last question in No focus opens All', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: { ...ONE_LEFT, nextStep: [JOB.id] }, own: ['customField_1'] });
    await open();
    await switchFocus(user, 'All', 'No focus');
    expect(cardIds()).toEqual(['customField_1']);

    await user.click(screen.getByRole('button', { name: /^Remove question/ }));

    expect(focusSwitch('All')).toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
  });

  it('The page stays in All when a question loses its focus later', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, 'nextStep', 'Job search');
    await user.keyboard('{Escape}');

    await tick(user, 'nextStep', 'Job search'); // now without a focus again
    await user.keyboard('{Escape}');

    expect(focusSwitch('All')).toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
    await reload();
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(await listOf(user, 'All')).toContain('No focus');
  });

  it.each(['guest', 'signed-in'] as const)('No focus is remembered after a reload (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, focuses, ticks: TICKS });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await reload();
    expect(focusSwitch('No focus')).toBeInTheDocument();
    expect(cardIds()).toEqual(['whatILearned', 'whatWouldDoDifferently']);
  });

  it('The page opens in All when No focus is no longer available', async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS });
    await open();
    await switchFocus(user, 'All', 'No focus');
    // Another device gives every question a focus.
    const before = server.data;
    server.data = { ...before, questions: before.questions.map(q => ({ ...q, focuses: [CAREER.id] })) };
    await reload();
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(cardIds()).toEqual(DEFAULT_CARDS);
    // It does not come back later.
    server.data = before;
    await reload();
    expect(focusSwitch('All')).toBeInTheDocument();
  });

  it.each(['guest', 'signed-in'] as const)('No focus is still remembered after the questions could not be loaded (%s)', async mode => {
    const user = userEvent.setup();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    setUpFocusPage({ mode, focuses, ticks: TICKS });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await letSavesFire();
    cleanup();

    const good = { fetch: global.fetch, questions: localStorage.getItem('jourin_questions') };
    if (mode === 'signed-in') {
      global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    } else {
      localStorage.removeItem('jourin_questions');
      localStorage.setItem('jourin_additional_fields', 'not json');
    }
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);
    await waitFor(() => expect(cardIds()).toEqual(DEFAULT_CARDS));
    expect(screen.queryByRole('button', { name: /^Focus:/ })).not.toBeInTheDocument();
    cleanup();

    global.fetch = good.fetch;
    if (good.questions) localStorage.setItem('jourin_questions', good.questions);
    localStorage.removeItem('jourin_additional_fields');
    await open();
    expect(focusSwitch('No focus')).toBeInTheDocument();
  });

  it('The closed switch shows No focus with the empty circle', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS });
    await open();
    expect(focusSwitch('All')).toHaveTextContent('◐All▾');
    await switchFocus(user, 'All', 'No focus');
    expect(focusSwitch('No focus')).toHaveTextContent('○No focus▾');
    const rows = await rowsOf(user, 'No focus');
    expect(rows.filter(row => row.getAttribute('aria-current') === 'true').map(row => row.textContent)).toEqual(['No focus']);
  });

  it('A focus already called No focus keeps working', async () => {
    const user = userEvent.setup();
    const old = { id: 'focus_9', name: 'No focus' };
    setUpFocusPage({ focuses: [CAREER, old], ticks: { whatWentWell: [old.id], nextStep: [CAREER.id] } });
    await open();

    const rows = await rowsOf(user, 'All');
    expect(rows.map(row => row.textContent)).toEqual(['All', 'Career Capital', 'No focus', 'No focus', '+ New focus', 'Edit focus list']);
    await user.click(rows[2]); // the focus
    expect(cardIds()).toEqual(['whatWentWell']);
    expect(focusSwitch('No focus')).toHaveTextContent('◐No focus▾');
    expect(focusIcon('whatWentWell')).toHaveTextContent('◐');
    const again = await rowsOf(user, 'No focus');
    expect(again.map(row => row.getAttribute('aria-current'))).toEqual([null, null, 'true', null, null, null]);
    await user.click(again[3]); // the view
    expect(cardIds()).toEqual(['whatILearned', 'whatWouldDoDifferently']);
    expect(focusSwitch('No focus')).toHaveTextContent('○No focus▾');
  });

  it('No focus is not a checkbox in the icon menu', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS });
    await open();
    await user.click(focusIcon('whatILearned'));
    expect(screen.getAllByRole('checkbox').map(box => box.closest('label')!.textContent)).toEqual(['Career Capital', 'Job search']);
  });

  it('Switching to and from No focus keeps typed text', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS });
    await open();
    await user.type(answerField('whatWentWell'), 'Shipped it');
    await switchFocus(user, 'All', 'No focus');
    await user.type(answerField('whatILearned'), 'Closures');
    await switchFocus(user, 'No focus', 'Career Capital');
    expect(answerField('whatWentWell')).toHaveValue('Shipped it');
    await switchFocus(user, 'Career Capital', 'No focus');
    expect(answerField('whatILearned')).toHaveValue('Closures');
  });

  it.each([
    ['a tick', { ...ONE_LEFT }, [] as string[]],
    ['a remove', { ...ONE_LEFT, nextStep: [CAREER.id] }, ['customField_1']],
  ])('The keyboard goes to the switch when No focus closes itself (%s)', async (how, ticks, own) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks, own });
    await open();
    await switchFocus(user, 'All', 'No focus');

    if (how === 'a tick') {
      await tick(user, 'nextStep', 'Career Capital');
      await user.keyboard('{Escape}');
    } else {
      await user.click(screen.getByRole('button', { name: /^Remove question/ }));
    }
    expect(focusSwitch('All')).toHaveFocus();

    // Nothing is left waiting: an empty focus opened next doesn't take the keyboard to "Add question".
    await switchFocus(user, 'All', 'Job search');
    expect(screen.getByText(EMPTY_FOCUS_MESSAGE)).toBeInTheDocument();
    expect(focusSwitch('Job search')).toHaveFocus();
  });

  it('adding a question below the last one, just after it got a focus, keeps No focus open', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, 'nextStep', 'Job search');

    await user.click(screen.getByRole('button', { name: /^Add question below/ }));

    expect(focusSwitch('No focus')).toBeInTheDocument();
    expect(cardIds()).toEqual([expect.stringMatching(/^customField_/)]);
  });

  it.each([
    ['others are left', TICKS, 'whatILearned'],
    ['it is the last one', ONE_LEFT, 'nextStep'],
  ])('+ on a question that just got a focus puts the keyboard in the new question (%s)', async (_case, ticks, id) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, id, 'Career Capital');

    await user.click(within(screen.getByTestId(`sortable-item-${id}`)).getByRole('button', { name: /^Add question below/ }));

    const newId = cardIds().find(card => card.startsWith('customField_'))!;
    expect(cardIds()).not.toContain(id);
    expect(answerField(newId)).toHaveFocus();
    await user.keyboard('Read a book');
    expect(answerField(newId)).toHaveValue('Read a book');
  });

  it('a click in the answer of the last question, just after it got a focus, keeps the keyboard there', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, 'nextStep', 'Job search');

    await user.click(answerField('nextStep'));

    expect(focusSwitch('All')).toBeInTheDocument();
    expect(answerField('nextStep')).toHaveFocus();
    await user.keyboard('Apply');
    expect(answerField('nextStep')).toHaveValue('Apply');
  });

  it('Reset on the last question, just after it got a focus, keeps the keyboard there', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT, titles: { nextStep: 'Next?' } });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, 'nextStep', 'Job search');

    await user.click(screen.getByRole('button', { name: 'Reset question "Next?"' }));

    expect(focusSwitch('All')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset question "What’s my next step?"' })).toHaveFocus();
    // One step back is the answer of the same question, and typing lands there.
    await user.tab({ shift: true });
    expect(answerField('nextStep')).toHaveFocus();
    await user.keyboard('Apply');
    expect(answerField('nextStep')).toHaveValue('Apply');
  });

  // The window is 768px high in jsdom. 16px stay free beside the element.
  it.each([
    ['below the window', 1400, 1500, [{ top: 748, behavior: 'instant' }]],
    ['above the window', -300, -200, [{ top: -316, behavior: 'instant' }]],
    ['higher than the window', 900, 1900, [{ top: 884, behavior: 'instant' }]],
    ['already in view', 600, 700, []],
  ])('What the user clicked stays in view when No focus closes itself (%s)', async (_case, top, bottom, scrolls) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, 'nextStep', 'Job search');
    const scrollBy = placeAt([{ id: 'nextStep', top, bottom }]);

    await user.click(answerField('nextStep'));

    expect(focusSwitch('All')).toBeInTheDocument();
    expect(scrolledBy(scrollBy)).toEqual(scrolls);
    expect(answerField('nextStep')).toHaveFocus();
  });

  it.each([
    ['the list is below the window', { top: 700, bottom: 744 }, { top: 744, bottom: 960 }, [{ top: 208, behavior: 'instant' }]],
    ['both are above it', { top: -900, bottom: -856 }, { top: -856, bottom: -640 }, [{ top: -916, behavior: 'instant' }]],
    ['higher than the window', { top: 700, bottom: 744 }, { top: 744, bottom: 1600 }, [{ top: 684, behavior: 'instant' }]],
    ['already in view', { top: 100, bottom: 144 }, { top: 144, bottom: 360 }, []],
  ])('The switch and its open list stay in view when No focus closes itself (%s)', async (_case, button, list, scrolls) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, 'nextStep', 'Job search');
    const scrollBy = placeAt([{ id: 'focus-switch', ...button }], list);

    await user.click(focusSwitch('No focus'));

    expect(focusSwitch('All')).toHaveAttribute('aria-expanded', 'true');
    expect(scrolledBy(scrollBy)).toEqual(scrolls);
  });

  it.each([
    ['Reset in Safari (the button gets no keyboard)', 'reset'],
    ['an empty spot of the card', 'card-of-nextStep'],
  ])('a click on %s stays in view too', async (_case, id) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await tick(user, 'nextStep', 'Job search');
    const reset = screen.getByRole('button', { name: /^Reset question/ });
    reset.id = 'reset';
    const scrollBy = placeAt([{ id, top: 1400, bottom: 1500 }]);

    if (id === 'reset') {
      fireEvent.mouseDown(reset);
      act(() => document.getElementById('card-of-nextStep')!.focus()); // Safari: the card gets it instead
      fireEvent.mouseUp(reset);
      fireEvent.click(reset);
    } else {
      await user.click(document.getElementById(id)!);
    }

    expect(focusSwitch('All')).toBeInTheDocument();
    expect(scrolledBy(scrollBy)).toEqual([{ top: 748, behavior: 'instant' }]);
  });

  it('after Escape the page follows the keyboard, not an earlier click', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await user.click(focusIcon('nextStep'));
    await user.tab();
    await user.keyboard(' ');
    // The browser scrolled to the switch when it got the keyboard; the icon is far below.
    const scrollBy = placeAt([{ id: 'focus-switch', top: 300, bottom: 344 }, { id: 'focus-of-nextStep', top: 1500, bottom: 1544 }]);
    await user.keyboard('{Escape}');
    expect(focusSwitch('All')).toHaveFocus();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('nothing scrolls after a click on plain text, or when the user chooses another view', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    render(<h1>My journal</h1>);
    await open();
    await switchFocus(user, 'All', 'No focus');
    let scrollBy!: jest.SpyInstance;
    for (const [from, to] of [['No focus', 'All'], ['All', 'No focus'], ['No focus', 'Job search'], ['Job search', 'No focus']]) {
      placeAt([]);
      await user.click(focusSwitch(from)); // opening the list may scroll, choosing a view may not
      scrollBy = placeAt([{ id: 'focus-switch', top: 2000, bottom: 2044 }]);
      await user.click(screen.getByRole('button', { name: to }));
      expect(focusSwitch(to)).toBeInTheDocument();
      expect(scrollBy).not.toHaveBeenCalled();
    }

    await tick(user, 'nextStep', 'Job search');
    await user.click(screen.getByRole('heading', { name: 'My journal' }));
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('a new focus made from the icon of the last question closes No focus only with the menu', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: ONE_LEFT });
    await open();
    await switchFocus(user, 'All', 'No focus');
    await user.click(focusIcon('nextStep'));
    await user.click(screen.getByRole('button', { name: '+ New focus' }));
    await user.type(screen.getByRole('textbox', { name: 'Focus name' }), 'Leadership{Enter}');
    expect(screen.getByRole('checkbox', { name: 'Leadership' })).toBeChecked();
    expect(focusSwitch('No focus')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(focusSwitch('All')).toBeInTheDocument();
  });
});
