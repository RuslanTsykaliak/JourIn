// US056: "Edit focus list" in the focus switch, on the home page, for guests and signed-in users.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from '../app/page';
import { TEMPLATES } from '@/modules/reflection/domain/templates';
import { answerField, cardIds, CAREER, focusIcon, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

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
/** The delete waits a moment after the question, to see what other tabs stored. */
const deleted = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 150)); });
async function deleteFocus(user: User, name: string) {
  await user.click(button(`Delete ${name}`));
  await deleted();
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

  describe('Delete', () => {
    let confirm: jest.SpyInstance;
    beforeEach(() => (confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)));

    it.each(modes)('Deleting a focus keeps all questions (%s)', async mode => {
      const user = userEvent.setup();
      const server = setUpFocusPage({ mode, ...BOTH });
      await open();
      await editList(user);
      await deleteFocus(user, 'Job search');
      expect(confirm.mock.calls).toEqual([["Delete focus 'Job search'? Your questions stay."]]);
      if (mode === 'signed-in') expect(server.data.focuses).toEqual([CAREER]); // at once, not after the debounce
      for (const again of [false, true]) {
        if (again) await reload();
        else await user.keyboard('{Escape}');
        expect(cardIds()).toEqual(CARDS);
        await user.click(focusSwitch('All'));
        expect(rows()).toEqual(['All', 'Career Capital', 'No focus', '+ New focus', 'Edit focus list']);
        await user.click(button('Career Capital'));
        expect(cardIds()).toEqual(['whatWentWell', 'whatILearned']);
        await switchFocus(user, 'Career Capital', 'No focus');
        expect(cardIds()).toEqual(['whatWouldDoDifferently', 'nextStep']);
        await switchFocus(user, 'No focus', 'All');
      }
    });

    it.each(modes)('Deleting the open focus switches to All without losing text (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...BOTH, open: JOB.id });
      await open();
      await user.type(answerField('nextStep'), 'Call the recruiter');
      await editList(user);
      await deleteFocus(user, 'Job search');
      expect(focusSwitch('All')).toBeInTheDocument();
      expect(localStorage.getItem(`jourin_open_focus:${mode === 'guest' ? 'guest' : 'user:user-1'}`)).toBe('#all'); // not the deleted id
      expect(cardIds()).toEqual(CARDS);
      expect(answerField('nextStep')).toHaveValue('Call the recruiter');
      await reload();
      expect(focusSwitch('All')).toBeInTheDocument();
      expect(answerField('nextStep')).toHaveValue('Call the recruiter');
    });

    it('Deleting the open focus switches to All without losing text (Career Capital, never chosen)', async () => {
      const user = userEvent.setup();
      const second = { id: 'focus_3', name: 'career capital' }; // it would open next, by its name
      setUpFocusPage({ focuses: [CAREER, second], ticks: { whatILearned: [CAREER.id] }, open: null });
      await open();
      await user.type(answerField('whatILearned'), 'Indexes');
      await editList(user);
      await deleteFocus(user, 'Career Capital');
      expect(focusSwitch('All')).toBeInTheDocument();
      expect(answerField('whatILearned')).toHaveValue('Indexes');
      await reload();
      expect(focusSwitch('All')).toBeInTheDocument();
    });

    it.each(modes)('Deleting a focus does not change old entries (%s)', async mode => {
      const user = userEvent.setup();
      const server = setUpFocusPage({ mode, ...BOTH, open: JOB.id });
      await open();
      const entries = await writeEntry(server);
      const before = entries();
      await editList(user);
      await deleteFocus(user, 'Job search');
      await letSavesFire();
      expect(focusSwitch('All')).toBeInTheDocument();
      expect(entries()).toEqual(before);
    });

    it('cancelling deletes nothing, and the keyboard stays there', async () => {
      confirm.mockReturnValue(false);
      const user = userEvent.setup();
      const server = setUpFocusPage({ mode: 'signed-in', ...BOTH, open: JOB.id });
      await open();
      await editList(user);
      await deleteFocus(user, 'Job search');
      await letSavesFire();
      expect(focusSwitch('Job search')).toBeInTheDocument();
      expect(button('Delete Job search')).toHaveFocus();
      expect(server.puts).toEqual([]);
    });

    it('deletes several in a row with the keyboard, and closes after the last one', async () => {
      const user = userEvent.setup();
      const third = { id: 'focus_3', name: 'Leadership' };
      setUpFocusPage({ ...BOTH, focuses: [CAREER, JOB, third], open: CAREER.id });
      await open();
      await editList(user);
      await user.tab();
      expect(button('Delete Career Capital')).toHaveFocus();
      await user.tab();
      await user.tab();
      await user.keyboard('{Enter}{Enter}'); // the second one is too soon
      await deleted();
      expect(confirm).toHaveBeenCalledTimes(1);
      expect(button('Delete Leadership')).toHaveFocus(); // the next one
      expect(focusSwitch('Career Capital')).toBeInTheDocument(); // the view stays
      await user.keyboard('{Enter}');
      await deleted();
      expect(button('Delete Career Capital')).toHaveFocus(); // the previous one
      await user.keyboard('{Enter}');
      await deleted();
      expect(focusSwitch('All')).toHaveFocus();
      expect(focusSwitch('All')).toHaveAttribute('aria-expanded', 'false');
      await user.click(focusSwitch('All'));
      expect(rows()).toEqual(['All', '+ New focus']);
    });

    it('deleting the last focus while No focus is open opens All', async () => {
      const user = userEvent.setup();
      setUpFocusPage({ focuses: [JOB], ticks: { nextStep: [JOB.id] }, open: '#no-focus' });
      await open();
      await user.type(answerField('whatWentWell'), 'Shipped');
      await editList(user);
      await deleteFocus(user, 'Job search');
      expect(focusSwitch('All')).toBeInTheDocument();
      expect(cardIds()).toEqual(CARDS);
      expect(answerField('whatWentWell')).toHaveValue('Shipped');
      expect(localStorage.getItem('jourin_open_focus:guest')).toBe('#all');
    });
  });

  describe('Delete a ready-made focus', () => {
    const BUG = TEMPLATES.find(template => template.id === 'fixingABug')!;
    const IDS = BUG.questions.map((_, i) => `customField_template_fixingABug_${i + 1}`);
    const TEMPLATE_COUNT = TEMPLATES.flatMap(template => template.questions).length;
    const READY_MADE = { templates: 'not-yet', open: 'focus_template_fixingABug' } as const;
    let confirm: jest.SpyInstance;
    beforeEach(() => (confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)));

    it.each(modes)('Deleting a ready-made focus removes only its unused questions (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, own: ['customField_1'], ...READY_MADE });
      await open();
      expect(cardIds()).toEqual(IDS);
      await user.click(button(`Add question below "${BUG.questions[0]}"`));
      const mine = cardIds()[1];
      await editList(user);
      await deleteFocus(user, 'Fixing a bug');
      expect(confirm.mock.calls).toEqual([
        ["Delete focus 'Fixing a bug' and its 5 ready-made questions? They won't come back. Your own questions and old entries stay."],
      ]);
      expect(button('Delete Working with AI')).toHaveFocus();
      for (const again of [false, true]) {
        if (again) await reload();
        expect(focusSwitch('All')).toBeInTheDocument();
        expect(cardIds()).toEqual(expect.arrayContaining([...CARDS, 'customField_1', mine]));
        expect(cardIds().filter(id => IDS.includes(id))).toEqual([]);
        expect(cardIds()).toHaveLength(CARDS.length + 2 + TEMPLATE_COUNT - IDS.length);
      }
      await user.click(focusSwitch('All'));
      expect(rows()).not.toContain('Fixing a bug');
    });

    it.each(modes)('A ready-made question that was renamed, has text or is in another focus stays (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...READY_MADE });
      await open();
      const [renamed, typed, shared, unused] = IDS;
      await user.dblClick(screen.getByText(BUG.questions[0]));
      const title = screen.getByDisplayValue(BUG.questions[0]);
      await user.clear(title);
      await user.type(title, 'What broke?{Enter}');
      await user.type(answerField(typed), 'A null');
      await user.click(focusIcon(shared));
      await user.click(screen.getByRole('checkbox', { name: 'Job search' }));
      await user.keyboard('{Escape}');
      await editList(user);
      await deleteFocus(user, 'Fixing a bug');
      expect(confirm).toHaveBeenCalledWith(
        "Delete focus 'Fixing a bug' and its 2 ready-made questions? They won't come back. Your own questions and old entries stay."
      );
      for (const again of [false, true]) {
        if (again) await reload();
        expect(cardIds().filter(id => IDS.includes(id))).toEqual([renamed, typed, shared]);
        expect(screen.getByText('What broke?')).toBeInTheDocument();
        expect(answerField(typed)).toHaveValue('A null');
        expect(focusIcon(shared)).toHaveAccessibleName(/\(Focus: Job search\)$/);
        expect(focusIcon(typed)).toHaveAccessibleName(/\(No focus\)$/);
      }
      expect(document.getElementById(unused)).toBeNull();
    });

    it('says it for one question, and says the questions stay when none goes', async () => {
      confirm.mockReturnValue(false);
      const user = userEvent.setup();
      setUpFocusPage(READY_MADE);
      await open();
      for (const id of IDS.slice(1)) fireEvent.change(answerField(id), { target: { value: 'Text' } });
      await editList(user);
      await deleteFocus(user, 'Fixing a bug');
      expect(confirm).toHaveBeenLastCalledWith("Delete focus 'Fixing a bug' and its 1 ready-made question? It won't come back. Your own questions and old entries stay.");
      await user.keyboard('{Escape}');
      expect(cardIds()).toEqual(IDS); // cancelled
      fireEvent.change(answerField(IDS[0]), { target: { value: 'Text' } });
      await editList(user);
      await deleteFocus(user, 'Fixing a bug');
      expect(confirm).toHaveBeenLastCalledWith("Delete focus 'Fixing a bug'? Your questions stay.");
    });

    it.each([
      ['another tab stored text for it', { [IDS[0]]: 'From another tab' }, IDS.slice(0, 1)],
      ['the stored text cannot be read', 'not json', IDS],
      ['another tab stored text while the question was asked', { [IDS[4]]: 'Just now' }, IDS.slice(4)],
    ])('a question stays when %s', async (when, draft, kept) => {
      const user = userEvent.setup();
      setUpFocusPage(READY_MADE);
      await open();
      const store = () => localStorage.setItem('jourin_current_draft', typeof draft === 'string' ? draft : JSON.stringify(draft));
      // Like Chrome: what another tab stores while the question is open is seen only a moment after the answer.
      if (when.includes('while')) confirm.mockImplementation(() => (setTimeout(store, 0), true));
      else store();
      await editList(user);
      await deleteFocus(user, 'Fixing a bug');
      expect(cardIds().filter(id => IDS.includes(id))).toEqual(kept);
    });
  });

  it('a ready-made question that another tab renamed while the question was asked stays (guest)', async () => {
    const user = userEvent.setup();
    setUpFocusPage({ templates: 'not-yet', open: 'focus_template_fixingABug' });
    await open();
    const id = 'customField_template_fixingABug_3';
    const rename = () => {
      for (const key of ['jourin_templates', 'jourin_questions']) {
        const stored = JSON.parse(localStorage.getItem(key)!);
        for (const question of stored.questions) if (question.id === id) question.title = 'Renamed elsewhere?';
        localStorage.setItem(key, JSON.stringify(stored));
      }
    };
    jest.spyOn(window, 'confirm').mockImplementation(() => (setTimeout(rename, 0), true));
    await editList(user);
    await deleteFocus(user, 'Fixing a bug');
    await reload();
    expect(cardIds().filter(id => id.includes('fixingABug'))).toEqual([id]);
    expect(screen.getByText('Renamed elsewhere?')).toBeInTheDocument();
  });

  it.each(modes)('Edit focus list shows every focus with Rename and Delete (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, ...BOTH });
    await open();
    await editList(user);
    const list = within(focusSwitch('All').parentElement!);
    expect(list.getAllByRole('listitem').map(row => row.textContent)).toEqual(['Career CapitalRenameDelete', 'Job searchRenameDelete']);
    expect(list.getAllByRole('button').slice(1).map(row => row.getAttribute('aria-label') ?? row.textContent)).toEqual([
      'Rename Career Capital', 'Delete Career Capital', 'Rename Job search', 'Delete Job search', 'Done',
    ]);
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

  it('Escape still closes the list after a click on a name in it', async () => {
    const user = userEvent.setup();
    setUpFocusPage(BOTH);
    await open();
    await editList(user);
    await user.click(within(focusSwitch('All').parentElement!).getByText('Job search'));
    expect(button('Done')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(focusSwitch('All')).toHaveFocus();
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
