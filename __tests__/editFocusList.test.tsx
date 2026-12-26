// US056: "Edit focus list" in the focus switch, on the home page, for guests and signed-in users.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from '../app/page';
import { answerField, cardIds, CAREER, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));

type User = ReturnType<typeof userEvent.setup>;
const modes = ['guest', 'signed-in'] as const;
const CARDS = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];
/** whatWentWell is in both, nextStep only in Job search, and whatWouldDoDifferently has no focus. */
const TICKS = { whatWentWell: [CAREER.id, JOB.id], whatILearned: [CAREER.id], nextStep: [JOB.id] };
const BOTH = { focuses: [CAREER, JOB], ticks: TICKS };

const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
const button = (name: string) => screen.getByRole('button', { name });
const switchName = () => screen.getByRole('button', { name: /^Focus:/ }).getAttribute('aria-label')!.replace('Focus: ', '');
const rows = () => within(focusSwitch(switchName()).parentElement!).getAllByRole('button').slice(1).map(row => row.textContent);
const nameField = () => screen.getByRole('textbox', { name: 'Focus name' });
async function open() {
  render(<Home />);
  await screen.findByRole('button', { name: /^Focus:/ });
  await waitFor(() => expect(cardIds()).not.toEqual([]));
}
async function reload() {
  await letSavesFire();
  cleanup();
  await open();
}
async function editList(user: User) {
  await user.click(focusSwitch(switchName()));
  await user.click(button('Edit focus list'));
}
async function rename(user: User, from: string, to: string) {
  await user.click(button(`Rename ${from}`));
  await user.clear(nameField());
  await user.type(nameField(), to);
  await user.click(button('Save'));
}
/** Writes an entry in the open focus and returns everything stored about it, to compare later. */
async function writeEntry(server: ReturnType<typeof setUpFocusPage>) {
  fireEvent.change(answerField('nextStep'), { target: { value: 'Call the recruiter' } });
  fireEvent.click(button('Generate Post'));
  await waitFor(() => expect(answerField('nextStep')).toHaveValue(''));
  await letSavesFire();
  const entries = () => ({
    browser: localStorage.getItem('jourin_past_entries'),
    server: JSON.stringify(server.entries),
    sent: (global.fetch as jest.Mock).mock.calls.filter(([url]) => String(url).startsWith('/api/journal')).length,
  });
  expect(JSON.stringify(entries())).toContain('Job search');
  return entries;
}

describe('Edit focus list', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
    jest.restoreAllMocks();
  });

  describe('Rename', () => {
    it.each(modes)('Renaming a focus keeps its questions (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...BOTH, open: JOB.id });
      await open();
      await editList(user);
      await user.click(button('Rename Job search'));
      expect(nameField()).toHaveValue('Job search');
      expect(nameField()).toHaveFocus();
      await user.clear(nameField());
      await user.type(nameField(), ' New job {Enter}');

      expect(focusSwitch('New job')).toBeInTheDocument();
      expect(cardIds()).toEqual(['whatWentWell', 'nextStep']);
      expect(button('Rename New job')).toHaveFocus(); // the list stays open
      await reload();
      expect(focusSwitch('New job')).toBeInTheDocument();
      expect(cardIds()).toEqual(['whatWentWell', 'nextStep']);
      await switchFocus(user, 'New job', 'Career Capital');
      expect(cardIds()).toEqual(['whatWentWell', 'whatILearned']);
    });

    it.each(modes)('Renaming a focus does not change old entries (%s)', async mode => {
      const user = userEvent.setup();
      const server = setUpFocusPage({ mode, ...BOTH, open: JOB.id });
      await open();
      const entries = await writeEntry(server);
      const before = entries();
      await editList(user);
      await rename(user, 'Job search', 'New job');
      await letSavesFire();
      expect(focusSwitch('New job')).toBeInTheDocument();
      expect(entries()).toEqual(before);
    });

    it('a name that cannot be used stays in the field with the message, and the own name can always be kept', async () => {
      const user = userEvent.setup();
      const old = { id: 'focus_3', name: 'No focus' };
      const server = setUpFocusPage({ mode: 'signed-in', focuses: [CAREER, JOB, old], ticks: TICKS });
      await open();
      await editList(user);
      await rename(user, 'Job search', 'career.capital');
      expect(screen.getByRole('alert')).toHaveTextContent('You already have a focus called Career Capital.');
      expect(nameField()).toHaveFocus();
      expect(nameField()).toHaveValue('career.capital');
      await user.clear(nameField());
      await user.type(nameField(), 'No focus{Enter}');
      expect(screen.getByRole('alert')).toHaveTextContent('“No focus” is already used. Choose another name.');
      await user.clear(nameField());
      await user.type(nameField(), 'job search{Enter}');
      expect(button('Rename job search')).toHaveFocus();

      await user.click(button('Rename No focus'));
      await user.keyboard('{Enter}');
      expect(button('Rename No focus')).toHaveFocus();
      await letSavesFire();
      expect(server.puts.map(put => (put.focusChanges as { renamedFocuses: unknown }).renamedFocuses)).toEqual([[{ id: JOB.id, name: 'job search' }]]);
    });

    it("the user's own Career Capital stays open when it is renamed", async () => {
      const user = userEvent.setup();
      setUpFocusPage({ ...BOTH, open: null });
      await open();
      expect(focusSwitch('Career Capital')).toBeInTheDocument();
      await editList(user);
      await rename(user, 'Career Capital', 'My skills');
      expect(focusSwitch('My skills')).toBeInTheDocument();
      await reload();
      expect(focusSwitch('My skills')).toBeInTheDocument();
    });

    it('a rename to Career Capital does not move the user out of All', async () => {
      const user = userEvent.setup();
      setUpFocusPage({ focuses: [JOB], ticks: { nextStep: [JOB.id] }, open: null });
      await open();
      expect(focusSwitch('All')).toBeInTheDocument();
      await editList(user);
      await rename(user, 'Job search', 'Career Capital');
      expect(focusSwitch('All')).toBeInTheDocument();
      await reload();
      expect(focusSwitch('All')).toBeInTheDocument();
    });
  });

  it('is the last line, and only there when there is a focus', async () => {
    const user = userEvent.setup();
    setUpFocusPage(BOTH);
    await open();
    await user.click(focusSwitch('All'));
    expect(rows()).toEqual(['All', 'Career Capital', 'Job search', 'No focus', '+ New focus', 'Edit focus list']);
    cleanup();
    localStorage.clear();
    setUpFocusPage();
    await open();
    await user.click(focusSwitch('All'));
    expect(rows()).toEqual(['All', '+ New focus']);
  });

  it('opens on the first Rename, Done goes back, and closing the menu starts over', async () => {
    const user = userEvent.setup();
    setUpFocusPage(BOTH);
    await open();
    await editList(user);
    expect(button('Rename Career Capital')).toHaveFocus();
    await user.click(button('Done'));
    expect(button('Edit focus list')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(button('Rename Career Capital')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(focusSwitch('All')).toHaveFocus();
    await user.click(focusSwitch('All'));
    expect(button('Edit focus list')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it('a double-click does only what the first click says', async () => {
    const user = userEvent.setup();
    setUpFocusPage(BOTH);
    await open();
    await user.click(focusSwitch('All'));
    // The second click lands on what is there after the first.
    fireEvent.click(button('Edit focus list'), { detail: 1 });
    fireEvent.click(button('Done'), { detail: 2 });
    expect(button('Done')).toBeInTheDocument();
    fireEvent.click(button('Rename Job search'), { detail: 1 });
    fireEvent.click(button('Save'), { detail: 2 });
    expect(nameField()).toHaveValue('Job search');
    fireEvent.click(button('Save'), { detail: 1 });
    expect(button('Rename Job search')).toBeInTheDocument();
  });
});
