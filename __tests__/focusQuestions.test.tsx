// US055: adding, moving and removing questions while a focus is open.
import React from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DragEndEvent } from '@dnd-kit/core';
import PromptInputSection from '../app/components/promptInputSection';
import { DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/question';
import { answerField, cardIds, CAREER, focusIcon, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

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
const HINT = /^Tap ○ next to a question/;
const EMPTY = 'No questions in this focus yet';
const savedOrder = () => JSON.parse(localStorage.getItem('jourin_dnd_order') ?? 'null');
const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });

/** Waits for the cards too: the form draws them just after the switch. */
async function open() {
  render(<PromptInputSection onPromptGenerated={jest.fn()} />);
  await screen.findByRole('button', { name: /^Focus:/ });
  await waitFor(() => expect(cardIds()).not.toEqual([]));
}

describe('Questions in a focus', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
  });

  it('A new question joins the open focus', async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode: 'signed-in', focuses: [CAREER, JOB], ticks: { nextStep: [CAREER.id] }, open: CAREER.id });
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

  it('The hint goes away when the focus gets its first question', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER], open: CAREER.id });
    await open();
    expect(screen.getByText(HINT)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add question below "What went well today?"' }));

    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it('In a focus, questions are added from the cards and no button follows the last one', async () => {
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { nextStep: [JOB.id] }, open: CAREER.id });
    await open();

    const names = screen.getAllByRole('button', { name: /^Add question/ }).map(button => button.getAttribute('aria-label'));
    expect(names).toEqual(DEFAULT_CARDS.slice(0, 3).map(id => `Add question below "${DEFAULT_QUESTION_TITLES[id]}"`));
    const form = document.querySelector('form')!;
    const lastCard = screen.getByTestId('sortable-item-whatWouldDoDifferently');
    expect(lastCard.contains(within(form).getAllByRole('button').at(-1)!)).toBe(true);
  });

  it('Dragging in a focus keeps hidden questions in their place', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { whatILearned: [JOB.id] }, own: ['customField_1'], open: CAREER.id });
    // An id of another account in this browser.
    localStorage.setItem('jourin_dnd_order', JSON.stringify([...DEFAULT_CARDS, 'customField_other', 'customField_1']));
    await open();

    await drag('whatWentWell', 'whatWouldDoDifferently');

    expect(cardIds()).toEqual(['whatWouldDoDifferently', 'whatWentWell', 'nextStep', 'customField_1']);
    expect(savedOrder()).toEqual(['whatWouldDoDifferently', 'whatILearned', 'whatWentWell', 'nextStep', 'customField_other', 'customField_1']);
    await switchFocus(user, 'Career Capital', 'All');
    expect(cardIds()).toEqual(['whatWouldDoDifferently', 'whatILearned', 'whatWentWell', 'nextStep', 'customField_1']);
  });

  it('An empty focus shows a message and Add question', async () => {
    const user = userEvent.setup();
    const ticks = Object.fromEntries([...DEFAULT_CARDS, 'customField_1'].map(id => [id, [CAREER.id]]));
    setUpFocusPage({ focuses: [CAREER, JOB], ticks, own: ['customField_1'], open: CAREER.id });
    await open();
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();

    await switchFocus(user, 'Career Capital', 'Job search');
    expect(cardIds()).toEqual([]);
    expect(screen.getByText(EMPTY)).toBeInTheDocument();
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(screen.queryByText(EMPTY)).not.toBeInTheDocument();
    expect(cardIds()).toHaveLength(1);
    const [newId] = cardIds();
    await waitFor(() => expect(document.getElementById(newId)).toHaveFocus());
    expect(savedOrder()).toEqual([...DEFAULT_CARDS, 'customField_1', newId]);
    await switchFocus(user, 'Job search', 'All');
    expect(cardIds()).toEqual([...DEFAULT_CARDS, 'customField_1', newId]);
  });

  it('removing the last question of a focus moves the keyboard to Add question', async () => {
    const user = userEvent.setup();
    const ticks = Object.fromEntries(DEFAULT_CARDS.map(id => [id, [CAREER.id]]));
    setUpFocusPage({ focuses: [CAREER, JOB], ticks, open: CAREER.id });
    await open();
    await switchFocus(user, 'Career Capital', 'Job search');
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    await waitFor(() => expect(cardIds()).toHaveLength(1));

    await user.click(screen.getByRole('button', { name: /^Remove question/ }));

    expect(screen.getByText(EMPTY)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add question' })).toHaveFocus();
  });

  it.each([
    ['ends', () => drag('whatWentWell', 'whatWentWell')],
    ['is cancelled', () => act(async () => cancelDrag())],
  ])('an open menu closes when a drag %s', async (_case, finishDrag) => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { whatILearned: [CAREER.id, JOB.id] }, open: CAREER.id });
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
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { whatILearned: [CAREER.id, JOB.id] }, open: CAREER.id });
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

  it('removing a question moves to the next shown one, never to a hidden one', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses: [CAREER, JOB], ticks: { nextStep: [JOB.id] }, own: ['customField_1'], open: CAREER.id });
    await open();

    await user.click(screen.getByRole('button', { name: /^Remove question/ }));

    expect(cardIds()).toEqual(DEFAULT_CARDS.slice(0, 3));
    expect(document.getElementById('whatWouldDoDifferently')).toHaveFocus();
    expect(focusSwitch('Career Capital')).toBeInTheDocument();
  });
});
