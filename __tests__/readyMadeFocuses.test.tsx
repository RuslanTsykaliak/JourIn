// US057: the ready-made focuses on the home page, for guests and signed-in users.
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from '../app/page';
import { TEMPLATES } from '@/modules/reflection/domain/templates';
import { prismaQuestionStore } from '@/modules/reflection/adapters/prismaQuestionStore';
import { answerField, cardIds, focusSwitch, JOB, setUpFocusPage, switchFocus } from './test-utils';

jest.mock('next-auth/react', () => ({ ...jest.requireActual('next-auth/react'), useSession: jest.fn() }));
jest.mock('next/navigation', () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));

const GENERAL = ['whatWentWell', 'whatILearned', 'whatWouldDoDifferently', 'nextStep'];
const NAMES = TEMPLATES.map(template => template.name);
const idsOf = (template: { id: string; questions: string[] }) => template.questions.map((_, i) => `customField_template_${template.id}_${i + 1}`);
const TEMPLATE_IDS = TEMPLATES.flatMap(idsOf);
const CAREER_IDS = idsOf(TEMPLATES[0]);
const [T1, T2] = CAREER_IDS;
const T1_TITLE = TEMPLATES[0].questions[0];
const modes = ['guest', 'signed-in'] as const;
const NEW = { open: null, templates: 'not-yet' } as const;

const letSavesFire = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
const generate = () => fireEvent.click(screen.getByRole('button', { name: 'Generate Post' }));
const guestEntries = () => JSON.parse(localStorage.getItem('jourin_past_entries') ?? '[]');
const storedDraft = () => JSON.parse(localStorage.getItem('jourin_current_draft') ?? '{}');
const cardWith = (id: string) => within(screen.getByTestId(`sortable-item-${id}`));
const switchName = () => screen.getByRole('button', { name: /^Focus:/ }).getAttribute('aria-label')!.replace('Focus: ', '');
async function listed(user: ReturnType<typeof userEvent.setup>) {
  await user.click(focusSwitch(switchName()));
  const rows = within(focusSwitch(switchName()).parentElement!).getAllByRole('button').slice(1).map(row => row.textContent);
  await user.keyboard('{Escape}');
  return rows;
}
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

describe('Ready-made focuses', () => {
  beforeEach(() => localStorage.clear());
  afterEach(async () => {
    cleanup();
    await letSavesFire();
    jest.restoreAllMocks();
  });

  it.each(modes)('A new user has the ready-made focuses with their questions (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, ...NEW });
    await open();
    expect(await listed(user)).toEqual(['All', ...NAMES, 'No focus', '+ New focus', 'Edit focus list']);
    let current = 'Career Capital';
    for (const template of TEMPLATES) {
      if (template.name !== current) await switchFocus(user, current, template.name);
      current = template.name;
      expect(cardIds()).toEqual(idsOf(template));
      for (const title of template.questions) expect(screen.getByText(title)).toBeInTheDocument();
    }
  });

  it('A guest gets the ready-made focuses in the browser', async () => {
    const user = userEvent.setup();
    setUpFocusPage(NEW);
    localStorage.clear(); // nothing stored at all, not even the general questions
    await open();
    expect(await listed(user)).toEqual(['All', ...NAMES, 'No focus', '+ New focus', 'Edit focus list']);
    expect(JSON.parse(localStorage.getItem('jourin_questions')!).questions).toHaveLength(61);
    expect((global.fetch as jest.Mock).mock.calls.filter(([url]) => url === '/api/questions')).toEqual([]);
  });

  it.each(modes)('All shows the general questions and every template question (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, ...NEW });
    await open();
    await switchFocus(user, 'Career Capital', 'All');
    expect(cardIds()).toEqual([...GENERAL, ...TEMPLATE_IDS]);
  });

  it('All shows 100 questions when the user has 100', async () => {
    const own = Array.from({ length: 40 }, (_, i) => `customField_${i}`);
    setUpFocusPage({ own, titles: Object.fromEntries(own.map(id => [`${id}_title`, `Question ${id}`])), open: '#all', templates: 'not-yet' });
    await open();
    expect(cardIds()).toEqual([...GENERAL, ...own, ...TEMPLATE_IDS]);
    expect(cardIds()).toHaveLength(100);
  });

  it.each(modes)('A general question shows in All and No focus (%s)', async mode => {
    const user = userEvent.setup();
    setUpFocusPage({ mode, ...NEW });
    await open();
    await switchFocus(user, 'Career Capital', 'No focus');
    expect(cardIds()).toEqual(GENERAL);
    await switchFocus(user, 'No focus', 'All');
    expect(cardIds()).toEqual(expect.arrayContaining(GENERAL));
  });

  describe('the first screen', () => {
    it.each(modes)('jourIn opens in Career Capital until the user chooses another view (new user, %s)', async mode => {
      setUpFocusPage({ mode, ...NEW });
      // Everything the page draws, so a moment of All would be seen.
      const drawn = new Set<string>();
      const observer = new MutationObserver(() => cardIds().forEach(id => drawn.add(id)));
      observer.observe(document.body, { childList: true, subtree: true });
      await open();
      observer.disconnect();
      expect(focusSwitch('Career Capital')).toBeInTheDocument();
      expect(cardIds()).toEqual(CAREER_IDS);
      expect([...drawn]).toEqual(CAREER_IDS);

      await reload();
      expect(focusSwitch('Career Capital')).toBeInTheDocument();
      expect(Object.keys(localStorage).filter(key => key.startsWith('jourin_open_focus'))).toEqual([]);
    });

    it.each(modes)('jourIn opens in Career Capital until the user chooses another view (existing user, %s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, own: ['customField_1'], focuses: [JOB], ticks: { customField_1: [JOB.id] }, ...NEW });
      await open();
      expect(cardIds()).toEqual(CAREER_IDS);
      await switchFocus(user, 'Career Capital', 'Job search');
      await reload();
      expect(focusSwitch('Job search')).toBeInTheDocument();
    });

    it.each(modes)('A user who chooses All still sees All after a reload (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...NEW });
      await open();
      await switchFocus(user, 'Career Capital', 'All');
      await reload();
      expect(focusSwitch('All')).toBeInTheDocument();
      expect(cardIds()).toHaveLength(60);
    });

    it.each(modes)('A user who chooses No focus still sees it after a reload (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...NEW });
      await open();
      await switchFocus(user, 'Career Capital', 'No focus');
      await reload();
      expect(focusSwitch('No focus')).toBeInTheDocument();
      expect(cardIds()).toEqual(GENERAL);
    });

    it.each([['never chose', null], ['Career Capital is remembered', 'focus_template_careerCapital']] as const)(
      'The page opens in All when Career Capital no longer exists (%s)',
      async (_case, remembered) => {
        for (const mode of modes) {
          localStorage.clear();
          setUpFocusPage({ mode, focuses: [JOB], ticks: { nextStep: [JOB.id] }, open: remembered });
          await open();
          expect(focusSwitch('All')).toBeInTheDocument();
          expect(cardIds()).toEqual(GENERAL);
          cleanup();
        }
      }
    );

    it.each(modes)('jourIn opens in the focus an existing user had chosen (%s)', async mode => {
      const existing = { mode, focuses: [JOB], ticks: { nextStep: [JOB.id] }, templates: NEW.templates };
      setUpFocusPage({ ...existing, open: JOB.id });
      await open();
      expect(focusSwitch('Job search')).toBeInTheDocument();
      // The same name: the template questions are in the user's focus.
      expect(cardIds()).toEqual(['nextStep', ...idsOf(TEMPLATES[1])]);
      cleanup();

      localStorage.clear();
      setUpFocusPage({ ...existing, open: '#no-focus' });
      await open();
      expect(focusSwitch('No focus')).toBeInTheDocument();
      expect(cardIds()).toEqual(GENERAL.slice(0, 3));
    });
  });

  describe('for people who already use jourIn', () => {
    const LEAD = { id: 'focus_7', name: 'Leadership' };
    const OLD = {
      own: ['customField_1', 'customField_2'],
      titles: { whatILearned: 'Learned?', customField_1_title: 'Exercise?', customField_2_title: 'Reading?' },
      focuses: [LEAD],
      ticks: { customField_1: [LEAD.id] },
    };

    it.each(modes)('An existing user gets the ready-made focuses after their own (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...OLD, ...NEW });
      await open();
      expect(await listed(user)).toEqual(['All', 'Leadership', ...NAMES, 'No focus', '+ New focus', 'Edit focus list']);
    });

    it.each(modes)("An existing user's questions, order, focuses and typed text do not change (%s)", async mode => {
      const user = userEvent.setup();
      const text = { whatWentWell: 'Shipped it', customField_1: 'Ran 5k' };
      setUpFocusPage({ mode, ...OLD, draft: text, ...NEW });
      const order = ['customField_2', 'nextStep', 'whatILearned', 'customField_1', 'whatWentWell', 'whatWouldDoDifferently'];
      localStorage.setItem('jourin_dnd_order', JSON.stringify(order));
      await open();
      // The text is hidden by the new first screen, and jourIn says so.
      expect(screen.getByText('Includes 2 answers hidden by this focus.')).toBeInTheDocument();
      await switchFocus(user, 'Career Capital', 'All');
      expect(cardIds()).toEqual([...order, ...TEMPLATE_IDS]);
      for (const title of ['Learned?', 'Exercise?', 'Reading?']) expect(screen.getByText(title)).toBeInTheDocument();
      for (const [id, value] of Object.entries(text)) expect(answerField(id)).toHaveValue(value);
      await switchFocus(user, 'All', 'Leadership');
      expect(cardIds()).toEqual(['customField_1']);
      await letSavesFire();
      expect(storedDraft()).toMatchObject(text);
    });

    it('A focus with the same name gets the template questions and keeps its own', async () => {
      const user = userEvent.setup();
      const mine = { id: 'focus_8', name: 'career.capital' };
      setUpFocusPage({ ...OLD, focuses: [mine, LEAD], ticks: { customField_2: [mine.id] }, ...NEW });
      await open();
      expect(focusSwitch('career.capital')).toBeInTheDocument(); // it opens there
      expect(cardIds()).toEqual(['customField_2', ...CAREER_IDS]);
      expect(await listed(user)).toEqual(['All', 'career.capital', 'Leadership', ...NAMES.slice(1), 'No focus', '+ New focus', 'Edit focus list']);
    });

    it.each(modes)('Nothing is added when the questions cannot be loaded (%s)', async mode => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const server = setUpFocusPage({ mode, ...OLD, ...NEW });
      if (mode === 'guest') {
        localStorage.removeItem('jourin_questions');
        localStorage.setItem('jourin_additional_fields', 'not json');
      }
      const works = global.fetch;
      if (mode === 'signed-in') global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
      render(<Home />);
      await waitFor(() => expect(cardIds()).toEqual(GENERAL));
      expect(screen.queryByRole('button', { name: /^Focus:/ })).not.toBeInTheDocument();
      await letSavesFire();
      expect(server.puts).toEqual([]);
      expect(localStorage.getItem('jourin_templates')).toBeNull();
      cleanup();

      // The next good load adds them, and opens in Career Capital.
      global.fetch = works;
      localStorage.removeItem('jourin_additional_fields');
      await open();
      expect(focusSwitch('Career Capital')).toBeInTheDocument();
    });
  });

  describe('using them', () => {
    async function rename(user: ReturnType<typeof userEvent.setup>, from: string, to: string) {
      await user.dblClick(screen.getByText(from));
      const input = screen.getByDisplayValue(from);
      await user.clear(input);
      await user.type(input, `${to}{Enter}`);
    }

    it.each(modes)('A template question can be renamed and removed but has no reset (%s)', async mode => {
      const user = userEvent.setup();
      const confirm = jest.spyOn(window, 'confirm');
      setUpFocusPage({ mode, ...NEW });
      await open();
      await rename(user, T1_TITLE, 'My skill?');
      expect(cardWith(T1).queryByRole('button', { name: /^Reset question/ })).not.toBeInTheDocument();
      await user.click(cardWith(T2).getByRole('button', { name: /^Remove question/ }));
      expect(confirm).not.toHaveBeenCalled(); // it has no text
      expect(cardIds()).toEqual(CAREER_IDS.filter(id => id !== T2));
      expect(screen.getByText('My skill?')).toBeInTheDocument();
    });

    it.each(modes)('A renamed template question is not added again (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...NEW });
      await open();
      await rename(user, T1_TITLE, 'My skill?');
      await reload();
      expect(cardIds()).toEqual(CAREER_IDS);
      expect(screen.getByText('My skill?')).toBeInTheDocument();
      expect(screen.queryByText(T1_TITLE)).not.toBeInTheDocument();
    });

    it.each(modes)('A removed template question does not come back (%s)', async mode => {
      const user = userEvent.setup();
      setUpFocusPage({ mode, ...NEW });
      await open();
      await user.click(cardWith(T2).getByRole('button', { name: /^Remove question/ }));
      await reload();
      expect(cardIds()).toEqual(CAREER_IDS.filter(id => id !== T2));
      // Nor with a later save.
      await rename(user, T1_TITLE, 'My skill?');
      await reload();
      expect(cardIds()).toEqual(CAREER_IDS.filter(id => id !== T2));
    });

    it.each(modes)('Removing a template question with text asks first (%s)', async mode => {
      const user = userEvent.setup();
      const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
      setUpFocusPage({ mode, ...NEW });
      await open();
      await user.type(answerField(T1), 'Closures');
      const remove = () => user.click(cardWith(T1).getByRole('button', { name: /^Remove question/ }));
      await remove();
      expect(confirm).toHaveBeenCalledWith('Delete this question and its answer?');
      expect(answerField(T1)).toHaveValue('Closures');
      confirm.mockReturnValue(true);
      await remove();
      expect(cardIds()).toEqual(CAREER_IDS.slice(1));
    });

    it.each(modes)('An entry written in Career Capital records that focus (%s)', async mode => {
      const user = userEvent.setup();
      const server = setUpFocusPage({ mode, ...NEW });
      await open();
      await user.type(answerField(T1), 'Closures');
      generate();
      const entries = () => (mode === 'guest' ? guestEntries() : server.entries);
      await waitFor(() => expect(entries()).toHaveLength(1));
      expect(entries()[0]).toMatchObject({ focus: 'Career Capital', [T1]: 'Closures' });
    });

    it.each(modes)('A new entry stores only the answered questions (%s)', async mode => {
      const user = userEvent.setup();
      const server = setUpFocusPage({ mode, ...NEW });
      await open();
      await user.type(answerField(T1), 'Closures');
      await letSavesFire();
      // The draft keeps every title.
      expect(TEMPLATE_IDS.every(id => typeof storedDraft()[`${id}_title`] === 'string')).toBe(true);
      generate();
      const entries = () => (mode === 'guest' ? guestEntries() : server.entries);
      await waitFor(() => expect(entries()).toHaveLength(1));
      expect(JSON.stringify(entries()[0]).match(/customField_template_\w+/g)!.every(key => key.startsWith(T1))).toBe(true);
      expect(entries()[0].customTitles).toEqual({ [`${T1}_title`]: T1_TITLE });
    });

    it('A new user finds Time Journaling and Goal in All', async () => {
      const user = userEvent.setup();
      setUpFocusPage(NEW);
      await open();
      const fields = () => [screen.queryByPlaceholderText(/^Select a time range/), screen.queryByPlaceholderText(/^What's your goal\?/)];
      for (const field of fields()) expect(field).not.toBeVisible();
      await switchFocus(user, 'Career Capital', 'All');
      for (const field of fields()) expect(field).toBeVisible();
    });

    it('Text typed as a guest in a template question is still there after sign-in', async () => {
      const user = userEvent.setup();
      setUpFocusPage(NEW);
      await open();
      await user.type(answerField(T1), 'Closures');
      await letSavesFire();
      cleanup(); // the sign-in page
      setUpFocusPage({ mode: 'signed-in', ...NEW });
      await open();
      expect(answerField(T1)).toHaveValue('Closures');
    });

    it('Text typed as a guest in a template question is still there when the account cannot store the templates yet', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const user = userEvent.setup();
      setUpFocusPage(NEW);
      await open();
      await user.type(answerField(T1), 'Closures');
      await letSavesFire();
      cleanup(); // the sign-in page

      // The real store and the route's answer; the database can be read, but not written.
      const server = setUpFocusPage({ mode: 'signed-in', ...NEW });
      const works = global.fetch;
      const noWrites = prismaQuestionStore({
        user: {
          findUnique: async () => ({ ...server.data, templatesAdded: null }),
          updateMany: async () => { throw new Error('connection reset'); },
        },
      } as unknown as Parameters<typeof prismaQuestionStore>[0]);
      global.fetch = jest.fn(async (url: string, options?: RequestInit) => {
        if (url !== '/api/questions') return works(url, options);
        const loaded = await noWrites.load('user-1').catch(() => null);
        return { ok: loaded !== null, status: loaded ? 200 : 500, json: async () => loaded };
      }) as unknown as typeof fetch;
      render(<Home />);
      await waitFor(() => expect(cardIds()).toEqual(GENERAL));
      await user.type(answerField('nextStep'), 'Apply');
      await letSavesFire();
      expect(storedDraft()).toMatchObject({ [T1]: 'Closures', nextStep: 'Apply' });
      cleanup();

      global.fetch = works;
      await open();
      expect(answerField(T1)).toHaveValue('Closures');
    });
  });
});
