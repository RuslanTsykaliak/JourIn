// US055: the ○/◐ icon beside each question's title, and its menu. Uses the real dnd-kit.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PromptInputSection from '../app/components/promptInputSection';
import { answerField, cardIds, CAREER, focusIcon, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));

const DEFAULT_CARDS = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];
const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
const card = (id: string) => screen.getByTestId(`sortable-item-${id}`);
const box = (name: string) => screen.getByRole('checkbox', { name });
const isDragging = () => screen.queryByText(/Picked up draggable item/) !== null;
const storedTicks = () => JSON.parse(localStorage.getItem('jourin_focuses')!).ticks;

async function open() {
  render(<PromptInputSection onPromptGenerated={jest.fn()} />);
  await screen.findByRole('button', { name: /^Focus:/ });
  await waitFor(() => expect(cardIds()).not.toEqual([]));
}

describe('Focus icon', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
  });

  it('A question can be in two focuses', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { nextStep: [CAREER.id] } });
    await open();

    await user.click(focusIcon('whatWentWell'));
    await user.click(box('Career Capital'));
    await user.click(box('Job search'));
    expect(box('Career Capital')).toBeChecked();
    expect(box('Job search')).toBeChecked();
    expect(storedTicks()).toEqual({ whatWentWell: [CAREER.id, JOB.id], nextStep: [CAREER.id] });

    // One labelled question, not two copies.
    await switchFocus(user, 'All', 'Career Capital');
    expect(cardIds()).toEqual(['whatWentWell', 'nextStep']);
    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).toEqual(['whatWentWell']);
  });

  it("The icon hint names the question's focuses", async () => {
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { whatWentWell: [CAREER.id], whatILearned: [JOB.id, CAREER.id] } });
    await open();

    for (const [id, title, sign, hint] of [
      ['whatWentWell', 'What went well today?', '◐', 'Focus: Career Capital'],
      ['whatILearned', 'What did I learn today?', '◐', 'Focus: Career Capital, Job search'],
      ['nextStep', 'What’s my next step?', '○', 'No focus'],
    ]) {
      const icon = focusIcon(id);
      expect(icon).toHaveAccessibleName(`${title} (${hint})`);
      expect(within(icon).getByText(sign)).toHaveAttribute('aria-hidden', 'true');
      // jsdom has no CSS: hidden by default, shown on hover or keyboard focus.
      expect(within(icon).getByText(hint)).toHaveClass('invisible', 'group-hover/focus:visible', 'group-focus-visible/focus:visible');
      // Left of the title, outside the label that starts a drag.
      expect(icon.closest('label')).toBeNull();
      expect(icon.compareDocumentPosition(card(id).querySelector('label')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it('The icon hint of a question without a focus says No focus', async () => {
    setUpFocusPage({ focuses: [CAREER] });
    await open();
    expect(focusIcon('nextStep')).toHaveAccessibleName('What’s my next step? (No focus)');
    expect(focusIcon('nextStep')).toHaveTextContent(/^○No focus$/);
  });

  it('The icon and switch work with the keyboard', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB] });
    await open();
    const onSubmit = jest.fn((event: Event) => event.preventDefault());
    document.querySelector('form')!.addEventListener('submit', onSubmit);

    // The switch: open, move down, choose.
    act(() => focusSwitch('All').focus());
    await user.keyboard('{Enter}');
    await user.tab();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Career Capital' })).toHaveFocus();
    await user.keyboard(' ');
    expect(focusSwitch('Career Capital')).toHaveFocus();

    await switchFocus(user, 'Career Capital', 'All');

    // The icon: open, tick with Space; Enter on a checkbox never submits the page's form.
    act(() => focusIcon('nextStep').focus());
    await user.keyboard(' ');
    await user.tab();
    expect(box('Career Capital')).toHaveFocus();
    await user.keyboard(' ');
    expect(box('Career Capital')).toBeChecked();
    await user.keyboard('{Enter}');
    // Browsers submit a form on Enter in a checkbox; jsdom does not, so check that it is prevented.
    expect(fireEvent.keyDown(box('Career Capital'), { key: 'Enter' })).toBe(false);

    // New focus: Enter in the name field creates it.
    await user.tab();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('textbox', { name: 'Focus name' })).toHaveFocus();
    await user.keyboard('Leadership{Enter}');
    expect(box('Leadership')).toBeChecked();
    expect(screen.getByRole('button', { name: '+ New focus' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(focusIcon('nextStep')).toHaveFocus();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    // Tab past the panel closes it.
    await user.keyboard('{Enter}');
    for (let i = 0; i < 5; i++) await user.tab();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(card('nextStep')).toContainElement(document.activeElement as HTMLElement);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(isDragging()).toBe(false);
    // A card is a group: a "button" would hide these controls from screen readers.
    expect(card('nextStep')).toHaveAttribute('role', 'group');
  });

  it("New focus from a question's icon ticks it and keeps the view", async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER], ticks: { nextStep: [CAREER.id] }, open: CAREER.id });
    await open();

    await user.click(focusIcon('nextStep'));
    await user.click(screen.getByRole('button', { name: '+ New focus' }));
    await user.type(screen.getByRole('textbox', { name: 'Focus name' }), 'Job search');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(box('Job search')).toBeChecked();
    expect(box('Career Capital')).toBeChecked();
    expect(focusSwitch('Career Capital')).toBeInTheDocument();
    expect(cardIds()).toEqual(['nextStep']);
  });

  it('A question leaving the open focus hides when the menu closes', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: Object.fromEntries(DEFAULT_CARDS.map(id => [id, [CAREER.id, JOB.id]])), open: CAREER.id });
    await open();

    await user.click(focusIcon('whatILearned'));
    await user.click(box('Career Capital'));
    expect(cardIds()).toEqual(DEFAULT_CARDS); // still here while the menu is open

    await user.keyboard('{Escape}');
    expect(cardIds()).toEqual(['whatWentWell', 'whatWouldDoDifferently', 'nextStep']);
    expect(focusIcon('whatWouldDoDifferently')).toHaveFocus(); // the next card

    // The last card goes to the one before it. A click elsewhere keeps its own place.
    await user.click(focusIcon('nextStep'));
    await user.click(box('Career Capital'));
    await user.keyboard('{Escape}');
    expect(focusIcon('whatWouldDoDifferently')).toHaveFocus();
    await user.click(focusIcon('whatWentWell'));
    await user.click(box('Career Capital'));
    await user.click(answerField('whatWouldDoDifferently'));
    expect(cardIds()).toEqual(['whatWouldDoDifferently']);
    expect(answerField('whatWouldDoDifferently')).toHaveFocus();

    // No card is left: the switch.
    await user.click(focusIcon('whatWouldDoDifferently'));
    await user.click(box('Career Capital'));
    await user.keyboard('{Escape}');
    expect(cardIds()).toEqual([]);
    expect(focusSwitch('Career Capital')).toHaveFocus();
  });

  it("Unticking a question's last focus hides it from that focus", async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { whatILearned: [CAREER.id], nextStep: [CAREER.id] }, open: CAREER.id });
    await open();

    await user.click(focusIcon('whatILearned'));
    await user.click(box('Career Capital'));
    expect(cardIds()).toEqual(['whatILearned', 'nextStep']); // still here while the menu is open
    await user.keyboard('{Escape}');

    expect(cardIds()).toEqual(['nextStep']);
    expect(focusIcon('nextStep')).toHaveFocus();
    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).toEqual([]);
    await switchFocus(user, 'Job search', 'All');
    expect(cardIds()).toEqual(DEFAULT_CARDS);
    expect(focusIcon('whatILearned')).toHaveAccessibleName('What did I learn today? (No focus)');
  });

  it('opening another menu closes the first one', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER] });
    await open();

    await user.click(focusIcon('whatWentWell'));
    await user.click(focusIcon('nextStep'));
    expect(focusIcon('whatWentWell')).toHaveAttribute('aria-expanded', 'false');
    expect(focusIcon('nextStep')).toHaveAttribute('aria-expanded', 'true');
    await user.click(focusSwitch('All'));
    expect(focusIcon('nextStep')).toHaveAttribute('aria-expanded', 'false');
    expect(focusSwitch('All')).toHaveAttribute('aria-expanded', 'true');
  });

  it('there are no icons when the questions could not be loaded', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    setUpFocusPage({ mode: 'signed-in' });
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    render(<PromptInputSection onPromptGenerated={jest.fn()} />);
    await waitFor(() => expect(cardIds()).toEqual(DEFAULT_CARDS));
    expect(focusIcon('nextStep')).toBeNull();
    jest.restoreAllMocks();
  });
});
