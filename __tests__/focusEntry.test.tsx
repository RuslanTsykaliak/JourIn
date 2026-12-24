// US055: writing and saving an entry while a focus hides some questions. Runs the whole home page.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from '../app/page';
import { MAX_ANSWER_LENGTH } from '@/modules/reflection/domain/entry';
import { answerField, cardIds, CAREER, focusIcon, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));

const NO_TITLE = 'One of your questions has no title. Double-click "Write your question" above your answer to name it.';
const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
const generate = () => fireEvent.click(screen.getByRole('button', { name: 'Generate Post' }));
const guestEntries = () => JSON.parse(localStorage.getItem('jourin_past_entries') ?? '[]');
const timeField = () => screen.getByPlaceholderText(/^Select a time range/);
const goalField = () => screen.getByPlaceholderText(/^What's your goal\?/);
const hiddenLine = () => screen.queryByText(/hidden by this focus/)?.textContent;

async function open() {
  render(<Home />);
  await screen.findByRole('button', { name: /^Focus:/ });
  await waitFor(() => expect(cardIds()).not.toEqual([]));
}

/** whatWentWell shows in Career Capital only, nextStep in Job search only; the others have no focus. */
const TICKS = { whatWentWell: [CAREER.id], nextStep: [JOB.id] };
const focuses = [CAREER, JOB];

describe('An entry written in a focus', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
    jest.restoreAllMocks();
  });

  it('A hidden answer is saved with the entry and used in the post', async () => {
    const server = setUpFocusPage({
      mode: 'signed-in', focuses, ticks: { ...TICKS, customField_1: [JOB.id] }, own: ['customField_1'],
      titles: { customField_1_title: 'Who did I write to?' }, open: CAREER.id,
      draft: { whatWentWell: 'Shipped it', nextStep: 'Apply', customField_1: 'Ann' },
    });
    await open();
    expect(answerField('nextStep')).toBeNull();

    generate();

    await waitFor(() => expect(server.entries).toHaveLength(1));
    expect(server.entries[0]).toMatchObject({ whatWentWell: 'Shipped it', nextStep: 'Apply', customField_1: 'Ann', customField_1_title: 'Who did I write to?' });
    await waitFor(() => expect(server.aiBodies).toHaveLength(1));
    expect(JSON.parse(server.aiBodies[0]).entry).toMatchObject({ nextStep: 'Apply', customField_1: 'Ann' });
    fireEvent.click(await screen.findByRole('button', { name: 'Show prompt' }));
    expect(screen.getByText(/What’s my next step\?: Apply/)).toHaveTextContent('Who did I write to?: Ann');
  });

  it.each(['guest', 'signed-in'] as const)('The entry records the focus name (%s)', async mode => {
    const server = setUpFocusPage({ mode, focuses, ticks: TICKS, open: CAREER.id, draft: { whatWentWell: 'Shipped it' } });
    await open();
    generate();

    const entries = () => (mode === 'guest' ? guestEntries() : server.entries);
    await waitFor(() => expect(entries()).toHaveLength(1));
    expect(entries()[0].focus).toBe('Career Capital');
    if (mode === 'signed-in') {
      // The focus is for the entry only: jourIn AI never gets it.
      await waitFor(() => expect(server.aiBodies).toHaveLength(1));
      expect(server.aiBodies[0]).not.toContain('Career Capital');
    }
  });

  it('An entry written in All has no focus', async () => {
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS, draft: { whatWentWell: 'Shipped it' } });
    await open();
    generate();
    await waitFor(() => expect(server.entries).toHaveLength(1));
    expect(server.entries[0]).not.toHaveProperty('focus');
  });

  it.each(['guest', 'signed-in'] as const)('An entry written in No focus has no focus label (%s)', async mode => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode, focuses, ticks: TICKS, draft: { whatILearned: 'Closures' } });
    await open();
    await switchFocus(user, 'All', 'No focus');
    generate();
    const entries = () => (mode === 'guest' ? guestEntries() : server.entries);
    await waitFor(() => expect(entries()).toHaveLength(1));
    expect(entries()[0]).toMatchObject({ whatILearned: 'Closures' });
    expect(entries()[0]).not.toHaveProperty('focus');
  });

  it('A focus already called No focus keeps working', async () => {
    const old = { id: 'focus_9', name: 'No focus' };
    const server = setUpFocusPage({ mode: 'signed-in', focuses: [old], ticks: { whatWentWell: [old.id] }, open: old.id, draft: { whatWentWell: 'Shipped it' } });
    await open();
    generate();
    await waitFor(() => expect(server.entries).toHaveLength(1));
    expect(server.entries[0].focus).toBe('No focus');
  });

  it('Hidden answers are saved and used in the post from No focus', async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({
      mode: 'signed-in', focuses, ticks: TICKS,
      draft: { whatILearned: 'Closures', nextStep: 'Apply', timeJournaling: 'Standup at nine' },
    });
    await open();
    await user.type(goalField(), 'Find a job');
    await switchFocus(user, 'All', 'No focus');
    expect(answerField('nextStep')).toBeNull();

    generate();

    const all = { whatILearned: 'Closures', nextStep: 'Apply', timeJournaling: 'Standup at nine', userGoal: 'Find a job' };
    await waitFor(() => expect(server.entries).toHaveLength(1));
    expect(server.entries[0]).toMatchObject(all);
    await waitFor(() => expect(server.aiBodies).toHaveLength(1));
    expect(JSON.parse(server.aiBodies[0]).entry).toMatchObject(all);
  });

  it('A hidden answer without a title blocks saving in No focus and opens All', async () => {
    const user = userEvent.setup();
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
    setUpFocusPage({ focuses, ticks: TICKS, titles: { nextStep: '' }, draft: { whatILearned: 'Closures', nextStep: 'Apply' } });
    await open();
    await switchFocus(user, 'All', 'No focus');

    generate();

    expect(alert).toHaveBeenCalledWith(NO_TITLE);
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(answerField('nextStep')).toHaveValue('Apply');
    expect(guestEntries()).toEqual([]);
  });

  it('an answer hidden in No focus that is too long blocks saving and opens All', async () => {
    const user = userEvent.setup();
    const long = 'x'.repeat(MAX_ANSWER_LENGTH + 1);
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS, draft: { whatILearned: 'Closures', nextStep: long } });
    await open();
    await switchFocus(user, 'All', 'No focus');

    generate();

    expect(screen.getByRole('alert')).toHaveTextContent('is too long');
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(answerField('nextStep')).toHaveValue(long);
    expect(server.entries).toEqual([]);
  });

  it('The entry records the focus open when Generate Post is clicked', async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS, open: CAREER.id, draft: { whatWentWell: 'Shipped it' } });
    // The first save gets no answer until the user has switched; the retry carries the same entry.
    let failFirst!: () => void;
    const real = global.fetch;
    global.fetch = jest.fn((url: string, options?: RequestInit) => {
      if (url === '/api/journal' && options?.method === 'POST' && !failFirst) {
        return new Promise((_, reject) => (failFirst = () => reject(new Error('offline'))));
      }
      return real(url, options);
    }) as unknown as typeof fetch;
    await open();

    generate();
    await waitFor(() => expect(failFirst).toBeDefined());
    await switchFocus(user, 'Career Capital', 'Job search');
    await act(async () => failFirst());

    await waitFor(() => expect(server.entries).toHaveLength(1));
    expect(server.entries[0].focus).toBe('Career Capital');
  });

  it('The line counts one or several hidden answers', async () => {
    const user = userEvent.setup();
    setUpFocusPage({
      focuses, ticks: { ...TICKS, whatILearned: [JOB.id] }, open: CAREER.id,
      draft: { whatWentWell: 'Shipped it', nextStep: 'Apply' },
    });
    await open();
    expect(hiddenLine()).toBe('Includes 1 answer hidden by this focus.');

    await switchFocus(user, 'Career Capital', 'All');
    await user.type(answerField('whatILearned'), 'Closures');
    expect(hiddenLine()).toBeUndefined();
    await switchFocus(user, 'All', 'Career Capital');
    expect(hiddenLine()).toBe('Includes 2 answers hidden by this focus.');
    // Above Generate Post.
    expect(screen.getByText(/hidden by this focus/).compareDocumentPosition(screen.getByRole('button', { name: 'Generate Post' }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('The line in No focus counts one or several answers not shown', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS, draft: { whatILearned: 'Closures', nextStep: 'Apply' } });
    await open();
    const line = () => screen.queryByText(/^Includes \d/)?.textContent;
    await user.type(goalField(), 'Find a job'); // the Goal never counts
    expect(line()).toBeUndefined();

    await switchFocus(user, 'All', 'No focus');
    expect(line()).toBe('Includes 1 answer not shown here.');

    await switchFocus(user, 'No focus', 'All');
    await user.type(timeField(), 'Standup at nine'); // Time Journaling does
    await switchFocus(user, 'All', 'No focus');
    expect(line()).toBe('Includes 2 answers not shown here.');

    // In a focus the words stay as they were.
    await switchFocus(user, 'No focus', 'Job search');
    expect(line()).toBe('Includes 2 answers hidden by this focus.');
    await switchFocus(user, 'Job search', 'All');
    await user.clear(timeField());
    await switchFocus(user, 'All', 'Job search');
    expect(line()).toBe('Includes 1 answer hidden by this focus.');
  });

  it.each(['guest', 'signed-in'] as const)('A new entry stores only the answered questions (%s)', async mode => {
    const server = setUpFocusPage({
      mode, own: ['customField_1', 'customField_2'],
      titles: { customField_1_title: 'Exercise?', customField_2_title: 'Reading?' },
      draft: { nextStep: 'Apply', customField_1: 'Ran 5k', customField_2: ' ' },
    });
    await open();
    localStorage.setItem('jourin_prompt_template', '[{{whatILearned}}]{{journalEntries}}');
    cleanup();
    await open();
    generate();

    const entries = () => (mode === 'guest' ? guestEntries() : server.entries);
    await waitFor(() => expect(entries()).toHaveLength(1));
    const [entry] = entries();
    expect(entry).toMatchObject({ nextStep: 'Apply', customField_1: 'Ran 5k', customField_1_title: 'Exercise?' });
    expect(entry.customTitles).toEqual({ nextStep: 'What’s my next step?', customField_1_title: 'Exercise?' });
    expect(JSON.stringify(entry)).not.toMatch(/Reading|customField_2/);
    fireEvent.click(await screen.findByRole('button', { name: 'Show prompt' }));
    expect(screen.getByText(/^\[\]What’s my next step\?: Apply/)).toHaveTextContent('Exercise?: Ran 5k');
    // The fields and the draft keep every title.
    await letSavesFire();
    expect(JSON.parse(localStorage.getItem('jourin_current_draft')!)).toMatchObject({
      customField_1_title: 'Exercise?', customField_2_title: 'Reading?',
    });
    expect(cardIds()).toEqual(expect.arrayContaining(['customField_1', 'customField_2']));
  });

  it('No line shows when no answer is hidden', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ focuses, ticks: TICKS, open: CAREER.id, draft: { whatWentWell: 'Shipped it', nextStep: '   ', timeJournaling: ' \n' } });
    await open();
    expect(hiddenLine()).toBeUndefined(); // blank hidden answers don't count
    await switchFocus(user, 'Career Capital', 'All');
    expect(hiddenLine()).toBeUndefined();
  });

  it('Hidden Time Journaling and Goal are still saved and used', async () => {
    const user = userEvent.setup();
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS, draft: { whatWentWell: 'Shipped it' } });
    await open();
    await user.type(timeField(), 'Standup at nine');
    await user.type(goalField(), 'Find a job');
    expect(hiddenLine()).toBeUndefined();

    await switchFocus(user, 'All', 'Career Capital');
    // Time Journaling counts, the Goal does not.
    expect(hiddenLine()).toBe('Includes 1 answer hidden by this focus.');
    generate();

    await waitFor(() => expect(server.entries).toHaveLength(1));
    expect(server.entries[0]).toMatchObject({ whatWentWell: 'Shipped it', timeJournaling: 'Standup at nine', userGoal: 'Find a job', focus: 'Career Capital' });
    await waitFor(() => expect(server.aiBodies).toHaveLength(1));
    expect(JSON.parse(server.aiBodies[0]).entry).toMatchObject({ timeJournaling: 'Standup at nine', userGoal: 'Find a job' });
    fireEvent.click(await screen.findByRole('button', { name: 'Show prompt' }));
    const prompt = screen.getByText(/What went well today\?: Shipped it/);
    expect(prompt).toHaveTextContent('Standup at nine');
    expect(prompt).toHaveTextContent('Find a job');

    // As in All: the saved answer is cleared, the Goal stays for the next entry.
    await switchFocus(user, 'Career Capital', 'All');
    expect(timeField()).toHaveValue('');
    expect(goalField()).toHaveValue('Find a job');
  });

  it('A hidden answer without a title blocks saving and opens All', async () => {
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
    setUpFocusPage({
      focuses, ticks: TICKS, titles: { nextStep: '' }, open: CAREER.id,
      draft: { whatWentWell: 'Shipped it', nextStep: 'Apply' },
    });
    await open();

    generate();

    expect(alert).toHaveBeenCalledWith(NO_TITLE);
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(answerField('nextStep')).toHaveValue('Apply');
    expect(answerField('whatWentWell')).toHaveValue('Shipped it');
    expect(guestEntries()).toEqual([]);
  });

  it('a problem in a shown question keeps the focus', async () => {
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
    setUpFocusPage({ focuses, ticks: TICKS, titles: { whatWentWell: '' }, open: CAREER.id, draft: { whatWentWell: 'Shipped it' } });
    await open();
    expect(focusIcon('whatWentWell')).toHaveAccessibleName('Question without a title (Focus: Career Capital)');
    generate();
    expect(alert).toHaveBeenCalledWith(NO_TITLE);
    expect(focusSwitch('Career Capital')).toBeInTheDocument();
  });

  it('A hidden answer that is too long blocks saving and opens All', async () => {
    const long = 'x'.repeat(MAX_ANSWER_LENGTH + 1);
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS, open: CAREER.id, draft: { whatWentWell: 'Shipped it', nextStep: long } });
    await open();

    generate();

    expect(screen.getByRole('alert')).toHaveTextContent('Your answer to "What’s my next step?" is too long. The limit is 20,000 characters.');
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(answerField('nextStep')).toHaveValue(long);
    expect(focusIcon('nextStep')).toBeInTheDocument();
    expect(server.entries).toEqual([]);
  });

  it('hidden Time Journaling that is too long blocks saving and opens All', async () => {
    const long = 'x'.repeat(MAX_ANSWER_LENGTH + 1);
    const server = setUpFocusPage({ mode: 'signed-in', focuses, ticks: TICKS, open: CAREER.id, draft: { whatWentWell: 'Shipped it', timeJournaling: long } });
    await open();
    expect(timeField()).not.toBeVisible();

    generate();

    expect(screen.getByRole('alert')).toHaveTextContent('Your answer to "Time Journaling" is too long. The limit is 20,000 characters.');
    expect(focusSwitch('All')).toBeInTheDocument();
    expect(timeField()).toBeVisible();
    expect(timeField()).toHaveValue(long);
    expect(server.entries).toEqual([]);
  });

  it('Your Journey does not show the focus of an entry', async () => {
    setUpFocusPage({ focuses, ticks: TICKS, open: CAREER.id, draft: { whatWentWell: 'Shipped it' } });
    await open();
    generate();
    await waitFor(() => expect(guestEntries()).toHaveLength(1));
    // Only the switch names it (its text; the icons and hints name focuses too, inside the form).
    const outside = screen.getAllByText(/Career Capital/).filter(node => !node.closest('form') && !focusSwitch('Career Capital').contains(node));
    expect(outside).toEqual([]);
  });
});
