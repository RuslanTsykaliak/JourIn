// US055: adding, moving and removing questions while a focus is open.
import React from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DragEndEvent } from '@dnd-kit/core';
import PromptInputSection from '../app/components/promptInputSection';
import { DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/question';
import { answerField, cardIds, CAREER, EMPTY_FOCUS_MESSAGE, focusIcon, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));

// jsdom has no layout to drag in, so the test ends the drag itself.
let endDrag: (event: DragEndEvent) => void;
let cancelDrag: () => void;
jest.mock('@dnd-kit/core', () => {
  const actual = jest.requireActual('@dnd-kit/core');
  return {
    ...actual,
    DndContext: (props: React.ComponentProps<typeof actual.DndContext>) => {
      endDrag = props.onDragEnd;
      cancelDrag = props.onDragCancel;
      return <actual.DndContext {...props} />;
    },
  };
});
const drag = (active: string, over: string) => act(async () => endDrag({ active: { id: active }, over: { id: over } } as DragEndEvent));

const DEFAULT_CARDS = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];
/** Every default question in Career Capital, with some of them changed. */
const inCareer = (changes: Record<string, string[]> = {}) => ({ ...Object.fromEntries(DEFAULT_CARDS.map(id => [id, [CAREER.id]])), ...changes });
const savedOrder = () => JSON.parse(localStorage.getItem('jourin_dnd_order') ?? 'null');
const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });

/** Waits for the cards or the empty message too: the form draws those just after the switch. */
async function open() {
  render(<PromptInputSection onPromptGenerated={jest.fn()} />);
  await screen.findByRole('button', { name: /^Focus:/ });
  await waitFor(() => expect(cardIds().length > 0 || screen.queryByText(EMPTY_FOCUS_MESSAGE) !== null).toBe(true));
}

describe('Questions in a focus', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
  });

  it('A new question joins the open focus', async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode: 'signed-in', focuses: [CAREER, JOB], ticks: inCareer(), open: CAREER.id });
    await open();

    await user.click(screen.getByRole('button', { name: 'Add question below "What went well today?"' }));

    await waitFor(() => expect(cardIds()).toHaveLength(5));
    const newId = cardIds()[1];
    await waitFor(() => expect(document.getElementById(newId)).toHaveFocus());
    await letSavesFire();
    expect(server.data.questions.find(q => q.id === newId)?.focuses).toEqual([CAREER.id]);
    expect(server.puts).toHaveLength(1);

    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).not.toContain(newId);
    // In All a new question has no focus.
    await switchFocus(user, 'Job search', 'All');
    await user.click(screen.getByRole('button', { name: 'Add question below "What went well today?"' }));
    await letSavesFire();
    expect(server.data.questions.find(q => q.id === cardIds()[1])?.focuses).toEqual([]);
  });

  it('The message goes away when the focus gets its first question', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], open: CAREER.id });
    await open();
    expect(screen.getByText(EMPTY_FOCUS_MESSAGE)).toBeInTheDocument();

    // A new question.
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(cardIds()).toHaveLength(1);
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();

    // One the user already has, the way the message says it.
    await switchFocus(user, 'Career Capital', 'Job search');
    expect(screen.getByText(EMPTY_FOCUS_MESSAGE)).toBeInTheDocument();
    await switchFocus(user, 'Job search', 'All');
    await user.click(focusIcon('nextStep'));
    await user.click(screen.getByRole('checkbox', { name: 'Job search' }));
    await switchFocus(user, 'All', 'Job search');
    expect(cardIds()).toEqual(['nextStep']);
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();
  });

  it('In a focus, questions are added from the cards and no button follows the last one', async () => {
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: inCareer({ nextStep: [JOB.id] }), open: CAREER.id });
    await open();

    const names = screen.getAllByRole('button', { name: /^Add question/ }).map(button => button.getAttribute('aria-label'));
    expect(names).toEqual(DEFAULT_CARDS.slice(0, 3).map(id => `Add question below "${DEFAULT_QUESTION_TITLES[id]}"`));
    const form = document.querySelector('form')!;
    const lastCard = screen.getByTestId('sortable-item-whatWouldDoDifferently');
    expect(lastCard.contains(within(form).getAllByRole('button').at(-1)!)).toBe(true);
  });

  it('Dragging in a focus keeps hidden questions in their place', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: inCareer({ whatILearned: [JOB.id], customField_1: [CAREER.id] }), own: ['customField_1'], open: CAREER.id });
    // An id of another account in this browser.
    localStorage.setItem('jourin_dnd_order', JSON.stringify([...DEFAULT_CARDS, 'customField_other', 'customField_1']));
    await open();

    await drag('whatWentWell', 'whatWouldDoDifferently');

    expect(cardIds()).toEqual(['whatWouldDoDifferently', 'whatWentWell', 'nextStep', 'customField_1']);
    expect(savedOrder()).toEqual(['whatWouldDoDifferently', 'whatILearned', 'whatWentWell', 'nextStep', 'customField_other', 'customField_1']);
    await switchFocus(user, 'Career Capital', 'All');
    expect(cardIds()).toEqual(['whatWouldDoDifferently', 'whatILearned', 'whatWentWell', 'nextStep', 'customField_1']);
  });

  it('Dragging in No focus keeps hidden questions in their place', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER], ticks: { whatILearned: [CAREER.id] } });
    await open();
    await switchFocus(user, 'All', 'No focus');

    await drag('whatWentWell', 'whatWouldDoDifferently');

    expect(cardIds()).toEqual(['whatWouldDoDifferently', 'whatWentWell', 'nextStep']);
    await switchFocus(user, 'No focus', 'All');
    expect(cardIds()).toEqual(['whatWouldDoDifferently', 'whatILearned', 'whatWentWell', 'nextStep']);
  });

  it('An empty focus shows a message, Add question and Show all questions', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: inCareer(), own: ['customField_1'], open: CAREER.id });
    await open();
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show all questions' })).not.toBeInTheDocument();

    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).toEqual([]);
    const message = screen.getByText(EMPTY_FOCUS_MESSAGE);
    expect(within(message.parentElement!).getAllByRole('button').map(button => button.textContent)).toEqual(['Add question', 'Show all questions']);

    // Show all questions: All opens, is remembered, and the keyboard is on the switch.
    await user.click(screen.getByRole('button', { name: 'Show all questions' }));
    expect(cardIds()).toEqual([...DEFAULT_CARDS, 'customField_1']);
    expect(focusSwitch('All')).toHaveFocus();
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();
    expect(localStorage.getItem('jourin_open_focus:guest')).toBe('#all');

    // Add question: a new question in this focus, after all the others.
    await switchFocus(user, 'All', 'Job search');
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(screen.queryByText(EMPTY_FOCUS_MESSAGE)).not.toBeInTheDocument();
    expect(cardIds()).toHaveLength(1);
    const [newId] = cardIds();
    await waitFor(() => expect(document.getElementById(newId)).toHaveFocus());
    expect(savedOrder()).toEqual([...DEFAULT_CARDS, 'customField_1', newId]);
    await switchFocus(user, 'Job search', 'All');
    expect(cardIds()).toEqual([...DEFAULT_CARDS, 'customField_1', newId]);
  });

  it('removing the last question of a focus moves the keyboard to Add question', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: inCareer(), open: JOB.id });
    await open();
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    await waitFor(() => expect(cardIds()).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: /^Remove question/ }));

    expect(screen.getByText(EMPTY_FOCUS_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add question' })).toHaveFocus();
  });

  it.each([
    ['ends', () => drag('whatWentWell', 'whatWentWell')],
    ['is cancelled', () => act(async () => cancelDrag())],
  ])('an open menu closes when a drag %s', async (_case, finishDrag) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: inCareer({ whatILearned: [CAREER.id, JOB.id] }), open: CAREER.id });
    await open();
    await user.click(focusSwitch('Career Capital'));
    await finishDrag();
    expect(focusSwitch('Career Capital')).toHaveAttribute('aria-expanded', 'false');

    // The icon's menu too. Its card hides then, and the keyboard goes to the next card.
    await user.click(focusIcon('whatILearned'));
    await user.click(screen.getByRole('checkbox', { name: 'Career Capital' }));
    await finishDrag();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(cardIds()).toEqual(['whatWentWell', 'whatWouldDoDifferently', 'nextStep']);
    expect(focusIcon('whatWouldDoDifferently')).toHaveFocus();
  });

  it.each([
    ['mouse', '[MouseLeft]'],
    ['finger', '[TouchA]'],
  ])('while a %s is pressed elsewhere, the page does not move until the click', async (_case, keys) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: inCareer({ whatILearned: [CAREER.id, JOB.id] }), open: CAREER.id });
    await open();
    await user.click(focusIcon('whatILearned'));
    await user.click(screen.getByRole('checkbox', { name: 'Career Capital' }));
    const target = answerField('nextStep');
    // At `mouseup` the keyboard focus has already moved, but the click has not happened yet.
    const atRelease: { moved: boolean; cards: string[] }[] = [];
    target.addEventListener('mouseup', () => atRelease.push({ moved: document.activeElement === target, cards: cardIds() }));

    await user.pointer({ keys, target });

    expect(atRelease).toEqual([{ moved: true, cards: DEFAULT_CARDS }]);
    expect(cardIds()).toEqual(['whatWentWell', 'whatWouldDoDifferently', 'nextStep']);
    expect(target).toHaveFocus();
  });

  it.each([
    ['others are left', inCareer()],
    ['it is the last one', { nextStep: [CAREER.id] }],
  ])('+ on a question that just left the focus puts the keyboard in the new question (%s)', async (_case, ticks) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER], ticks, open: CAREER.id });
    await open();
    await user.click(focusIcon('nextStep'));
    await user.click(screen.getByRole('checkbox', { name: 'Career Capital' }));

    await user.click(screen.getByRole('button', { name: 'Add question below "What’s my next step?"' }));

    const newId = cardIds().at(-1)!;
    expect(newId).toMatch(/^customField_/);
    expect(cardIds()).not.toContain('nextStep');
    expect(answerField(newId)).toHaveFocus();
    await user.keyboard('Read a book');
    expect(answerField(newId)).toHaveValue('Read a book');
  });

  it('removing a question moves to the next shown one, never to a hidden one', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: inCareer({ nextStep: [JOB.id], customField_1: [CAREER.id] }), own: ['customField_1'], open: CAREER.id });
    await open();

    await user.click(screen.getByRole('button', { name: /^Remove question/ }));

    expect(cardIds()).toEqual(DEFAULT_CARDS.slice(0, 3));
    expect(document.getElementById('whatWouldDoDifferently')).toHaveFocus();
    expect(focusSwitch('Career Capital')).toBeInTheDocument();
  });
});
