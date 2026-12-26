// US055: what the page keeps, sends and remembers about focuses.
import { act, renderHook } from '@testing-library/react';
import { QUESTION_SAVE_DELAY_MS, useQuestions, type SessionStatus } from '@/modules/reflection/ui/useQuestions';
import { useOpenFocus } from '@/modules/reflection/ui/useOpenFocus';
import { localQuestionRepository } from '@/modules/reflection/adapters/localQuestionRepository';
import { ALL_VIEW, NO_FOCUS_VIEW, withTicks, type FocusChanges, type FocusView, type QuestionsAndFocuses } from '@/modules/reflection/domain/focus';
import { questionsFromLegacy } from '@/modules/reflection/domain/question';
import { withoutTemplates } from '../../test-utils';

const CAREER = { id: 'focus_1', name: 'Career Capital' };
const JOB = { id: 'focus_2', name: 'Job search' };

type Save = { data: QuestionsAndFocuses; changes: FocusChanges | null; userId?: string; finish: (ok?: boolean) => Promise<void> };
let saves: Save[];
const server = {
  load: jest.fn(),
  save: (data: QuestionsAndFocuses, changes: FocusChanges | null, userId?: string) =>
    new Promise<void>((resolve, reject) => {
      saves.push({
        data,
        changes,
        userId,
        finish: (ok = true) => act(async () => (ok ? resolve() : reject(new Error('offline')))),
      });
    }),
};
const repositories = { server, browser: localQuestionRepository };

const render = (status: SessionStatus) =>
  renderHook(({ status, userId }: { status: SessionStatus; userId?: string }) => useQuestions(status, userId, repositories), {
    initialProps: { status, userId: 'a' } as { status: SessionStatus; userId?: string },
  });
const debounced = () => act(async () => jest.advanceTimersByTime(QUESTION_SAVE_DELAY_MS));
async function signedIn() {
  const hook = render('authenticated');
  await act(async () => void (await hook.result.current.load()));
  return hook;
}

describe('useQuestions', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.clear();
    withoutTemplates();
    saves = [];
    server.load.mockReset().mockResolvedValue({ questions: questionsFromLegacy(null, null), focuses: [CAREER] });
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('a title edit asks for no focus change', async () => {
    const { result } = await signedIn();
    act(() => result.current.setTitle('nextStep', 'Next?'));
    await debounced();
    expect(saves.map(save => save.changes)).toEqual([null]);
  });

  it("a failed save's changes go with the next save", async () => {
    const { result } = await signedIn();
    act(() => result.current.setTicks('nextStep', [CAREER.id]));
    await debounced();
    await saves[0].finish(false);

    act(() => result.current.setTitle('whatWentWell', 'Wins'));
    await debounced();
    expect(saves[1].changes).toEqual({ put: [], ticks: { nextStep: [CAREER.id] } });
    await saves[1].finish();

    // Confirmed now, so it is not sent again; a deliberate untick is.
    act(() => result.current.setTicks('nextStep', []));
    await debounced();
    expect(saves[2].changes).toEqual({ put: [], ticks: { nextStep: [] } });
  });

  it('sends one save at a time, and only the latest list waits', async () => {
    const { result } = await signedIn();
    for (const title of ['one', 'two', 'three']) {
      act(() => result.current.setTitle('nextStep', title));
      await debounced();
    }
    expect(saves).toHaveLength(1);
    await saves[0].finish();
    expect(saves).toHaveLength(2);
    expect(saves[1].data.questions[3].title).toBe('three');
    await saves[1].finish();
    expect(saves).toHaveLength(2);
  });

  it('an edit made before the questions are loaded is never sent', async () => {
    let finishLoad!: (data: QuestionsAndFocuses) => void;
    server.load.mockReturnValue(new Promise(resolve => (finishLoad = resolve)));
    const { result } = render('authenticated');
    act(() => void result.current.load());
    act(() => result.current.setTitle('nextStep', 'Guest title'));
    await act(async () => finishLoad({ questions: questionsFromLegacy(null, null), focuses: [] }));
    await debounced();
    expect(saves).toEqual([]);
  });

  it('each save says for which account the questions were loaded', async () => {
    const { result, rerender } = await signedIn();
    act(() => result.current.setTitle('nextStep', 'Next?'));
    await debounced();
    // Account B now, but A's questions are still on the page: they are never sent as B's.
    rerender({ status: 'authenticated', userId: 'b' });
    act(() => result.current.setTitle('nextStep', 'Then?'));
    await saves[0].finish();
    await debounced();
    await saves[1].finish(false); // refused
    await act(async () => void (await result.current.load()));
    act(() => result.current.setTitle('nextStep', 'Now?'));
    await debounced();
    expect(saves.map(save => save.userId)).toEqual(['a', 'a', 'b']);
  });

  it('a waiting save of an earlier load is never sent to the next account', async () => {
    const { result } = await signedIn();
    act(() => result.current.setTitle('nextStep', 'From the first account'));
    await act(async () => void (await result.current.load()));
    await debounced();
    expect(saves).toEqual([]);
  });

  describe('switching from account A to B while A is still on its way', () => {
    const dataOf = (title: string, focuses: QuestionsAndFocuses['focuses']): QuestionsAndFocuses => ({
      questions: questionsFromLegacy({ nextStep: title }, null),
      focuses,
    });
    const B = dataOf('From B', [JOB]);

    /** Starts loading A, then loads B completely. The caller ends A's load. */
    async function loadBBeforeA() {
      let endA!: { resolve: (data: QuestionsAndFocuses) => void; reject: (error: Error) => void };
      server.load
        .mockReturnValueOnce(new Promise((resolve, reject) => (endA = { resolve, reject })))
        .mockResolvedValueOnce(B);
      const { result } = render('authenticated');
      let loadedA!: ReturnType<typeof result.current.load>;
      act(() => void (loadedA = result.current.load()));
      await act(async () => void (await result.current.load()));
      return { result, endA, loadedA };
    }

    it("a late load of A is ignored", async () => {
      const { result, endA, loadedA } = await loadBBeforeA();

      await act(async () => endA.resolve(dataOf('From A', [CAREER])));

      expect(await loadedA).toBeNull();
      expect(result.current.questions).toEqual(B.questions);
      expect(result.current.focuses).toEqual([JOB]);
    });

    it("a late failed load of A says nothing about B's questions", async () => {
      const { result, endA } = await loadBBeforeA();

      await act(async () => endA.reject(new Error('offline')));

      expect(result.current).toMatchObject({ loadFailed: false, canEditFocuses: true, focuses: [JOB] });
    });

    it("a late confirmation of A's save does not count for B", async () => {
      server.load.mockResolvedValueOnce(dataOf('From A', [CAREER])).mockResolvedValueOnce(B);
      const { result } = await signedIn();
      act(() => result.current.setTicks('nextStep', [CAREER.id]));
      await debounced();
      await act(async () => void (await result.current.load())); // B
      await saves[0].finish();

      act(() => result.current.setTitle('whatWentWell', 'Wins'));
      await debounced();
      // Compared with B's own list, a title edit changes no focus.
      expect(saves[1].data.focuses).toEqual([JOB]);
      expect(saves[1].changes).toBeNull();
    });
  });

  it('two focuses made in one event both count, and the second same name is refused', async () => {
    const { result } = await signedIn();
    act(() => {
      expect(result.current.createFocus(' Leadership ', 'nextStep')).toMatchObject({ ok: true, focus: { name: 'Leadership' } });
      expect(result.current.createFocus('leadership')).toMatchObject({ ok: false, reason: 'duplicate', existing: 'Leadership' });
    });
    const [, created] = result.current.focuses;
    expect(created.id).toMatch(/^focus_\d+_[a-z0-9]+$/);
    await debounced();
    expect(saves[0].changes).toEqual({ put: [created], ticks: { nextStep: [created.id] } });
  });

  describe('renaming and deleting a focus', () => {
    beforeEach(() =>
      server.load.mockResolvedValue({ questions: withTicks(questionsFromLegacy(null, null), 'nextStep', [JOB.id]), focuses: [CAREER, JOB] })
    );

    it('a rename is saved under the same id, and an unchanged name saves nothing', async () => {
      const { result } = await signedIn();
      act(() => void expect(result.current.renameFocus(JOB.id, ' Job search ')).toEqual({ ok: true, focus: JOB }));
      act(() => void expect(result.current.renameFocus(JOB.id, 'career capital')).toEqual({ ok: false, reason: 'duplicate', existing: 'Career Capital' }));
      await debounced();
      expect(saves).toEqual([]);
      act(() => void expect(result.current.renameFocus(JOB.id, 'New job')).toEqual({ ok: true, focus: { id: JOB.id, name: 'New job' } }));
      await debounced();
      expect(result.current.focuses).toEqual([CAREER, { id: JOB.id, name: 'New job' }]);
      expect(saves.map(save => save.changes)).toEqual([{ put: [], ticks: {}, renamedFocuses: [{ id: JOB.id, name: 'New job' }] }]);
    });

    it('a delete can take unused template questions along, in the same save', async () => {
      const unused = { id: 'customField_template_jobSearch_1', title: 'T', isDefault: false, order: 5, focuses: [JOB.id] };
      server.load.mockResolvedValue({ questions: [...questionsFromLegacy(null, null), unused], focuses: [CAREER, JOB] });
      const { result } = await signedIn();
      act(() => result.current.deleteFocus(JOB.id, [unused.id]));
      expect(result.current.questions).toEqual(questionsFromLegacy(null, null));
      expect(saves.map(save => save.changes)).toEqual([
        { put: [], ticks: {}, removedFocuses: [JOB.id], unusedQuestions: [{ id: unused.id, title: 'T' }] },
      ]);
    });

    it('a delete is saved at once, and a failed one goes with the next save', async () => {
      const { result } = await signedIn();
      act(() => result.current.deleteFocus(JOB.id));
      expect(result.current.focuses).toEqual([CAREER]);
      expect(result.current.questions.find(q => q.id === 'nextStep')?.focuses).toEqual([]);
      const changes = { put: [], ticks: {}, removedFocuses: [JOB.id] };
      expect(saves.map(save => save.changes)).toEqual([changes]); // no debounce: a quick reload must not bring it back
      await saves[0].finish(false);
      act(() => result.current.setTitle('whatWentWell', 'Wins'));
      await debounced();
      expect(saves[1].changes).toEqual(changes);
      await saves[1].finish();
      act(() => result.current.setTitle('whatWentWell', 'Wins today'));
      await debounced();
      expect(saves[2].changes).toBeNull();
    });
  });

  it('focuses cannot be edited while the questions are not loaded, or when loading failed', async () => {
    server.load.mockRejectedValue(new Error('offline'));
    const { result } = render('authenticated');
    expect(result.current.canEditFocuses).toBe(false);
    await act(async () => void (await result.current.load()));
    expect(result.current).toMatchObject({ canEditFocuses: false, loadFailed: true, focuses: [] });
  });

  it("a guest's focus is written at once, and not under an account after signing in", async () => {
    const { result, rerender } = render('unauthenticated');
    act(() => void result.current.load());
    act(() => void result.current.createFocus('Job search', 'nextStep'));
    expect(localQuestionRepository.loadNow().focuses.map(focus => focus.name)).toEqual(['Job search']);
    const stored = localStorage.getItem('jourin_focuses');

    rerender({ status: 'authenticated' });
    act(() => void result.current.load());
    expect(result.current.focuses).toEqual([]); // still loading
    await act(async () => {});
    expect(result.current.focuses).toEqual([CAREER]);
    await debounced();
    expect(saves).toEqual([]);
    expect(localStorage.getItem('jourin_focuses')).toBe(stored);
  });
});

describe('useOpenFocus', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
  });
  const inFocus = (focusId: string): FocusView => ({ kind: 'focus', focusId });
  const LOADED = { ready: true, noFocusAvailable: true };
  /** The hook after a page load, for one person. */
  const load = (owner: string, state = LOADED) => {
    const hook = renderHook((props: typeof LOADED & { owner: string }) => useOpenFocus(props.owner, [CAREER, JOB], props), {
      initialProps: { owner, ...state },
    });
    act(() => hook.result.current.restore());
    return hook;
  };
  const viewAfterLoad = (owner: string, state = LOADED) => load(owner, state).result.current.view;
  const choose = (owner: string, view: FocusView) => {
    const { result } = load(owner);
    act(() => result.current.open(view));
  };

  it('remembers the open focus per person', () => {
    choose('guest', inFocus(CAREER.id));
    choose('user:a', inFocus(JOB.id));
    expect(viewAfterLoad('guest')).toEqual(inFocus(CAREER.id));
    expect(viewAfterLoad('user:a')).toEqual(inFocus(JOB.id));
    expect(viewAfterLoad('user:b')).toEqual(inFocus(CAREER.id)); // never chose
    choose('guest', ALL_VIEW);
    expect(viewAfterLoad('guest')).toEqual(ALL_VIEW);
  });

  it('opens in All when the remembered focus is gone, and loading writes nothing', () => {
    localStorage.setItem('jourin_open_focus:guest', 'focus_gone');
    expect(viewAfterLoad('guest')).toEqual(ALL_VIEW);
    expect(localStorage.getItem('jourin_open_focus:guest')).toBe('focus_gone');
  });

  it('jourIn opens in Career Capital until the user chooses another view', () => {
    const { result } = load('guest');
    expect(result.current.view).toEqual(inFocus(CAREER.id));
    // After a failed load too, and the next good load opens there.
    expect(viewAfterLoad('guest', { ready: false, noFocusAvailable: false })).toEqual(inFocus(CAREER.id));
    expect(localStorage.getItem('jourin_open_focus:guest')).toBeNull(); // opening there is not a choice
    act(() => result.current.open(inFocus(JOB.id)));
    expect(viewAfterLoad('guest')).toEqual(inFocus(JOB.id));
  });

  it('A user who chooses All still sees All after a reload', () => {
    choose('guest', ALL_VIEW);
    expect(viewAfterLoad('guest')).toEqual(ALL_VIEW);
    expect(viewAfterLoad('user:a')).toEqual(inFocus(CAREER.id));
  });

  it('A user who chooses No focus still sees it after a reload', () => {
    choose('guest', NO_FOCUS_VIEW);
    expect(viewAfterLoad('guest')).toEqual(NO_FOCUS_VIEW);
  });

  it('The page opens in All when Career Capital no longer exists', () => {
    const { result } = renderHook(() => useOpenFocus('guest', [JOB], LOADED));
    act(() => result.current.restore());
    expect(result.current.view).toEqual(ALL_VIEW);
  });

  it('No focus is remembered after a reload', () => {
    choose('guest', NO_FOCUS_VIEW);
    expect(viewAfterLoad('guest')).toEqual(NO_FOCUS_VIEW);
    expect(viewAfterLoad('user:a')).toEqual(inFocus(CAREER.id)); // never chose
  });

  it('The page stays in All when a question loses its focus later', () => {
    choose('guest', NO_FOCUS_VIEW);
    const { result, rerender } = load('guest');
    rerender({ owner: 'guest', ready: true, noFocusAvailable: false });
    expect(result.current.view).toEqual(ALL_VIEW);
    rerender({ owner: 'guest', ...LOADED });
    expect(result.current.view).toEqual(ALL_VIEW);
    expect(viewAfterLoad('guest')).toEqual(ALL_VIEW);
  });

  it('No focus never shows for a moment without questions while it closes', () => {
    choose('guest', NO_FOCUS_VIEW);
    const rendered: string[] = [];
    const hook = renderHook(
      (state: typeof LOADED) => {
        const result = useOpenFocus('guest', [CAREER], state);
        rendered.push(result.view.kind);
        return result;
      },
      { initialProps: LOADED }
    );
    act(() => hook.result.current.restore());
    expect(rendered.at(-1)).toBe('no-focus');
    rendered.length = 0;
    hook.rerender({ ready: true, noFocusAvailable: false });
    expect(new Set(rendered)).toEqual(new Set(['all']));
  });

  it('The page opens in All when No focus is no longer available', () => {
    choose('guest', NO_FOCUS_VIEW);
    expect(viewAfterLoad('guest', { ready: true, noFocusAvailable: false })).toEqual(ALL_VIEW);
    expect(viewAfterLoad('guest')).toEqual(ALL_VIEW); // All is what is remembered now
  });

  it('No focus is still remembered after the questions could not be loaded', () => {
    choose('guest', NO_FOCUS_VIEW);
    expect(viewAfterLoad('guest', { ready: false, noFocusAvailable: false })).toEqual(ALL_VIEW);
    expect(viewAfterLoad('guest')).toEqual(NO_FOCUS_VIEW);
  });

  it("signing in opens the account's own view and leaves the guest's alone", () => {
    choose('user:a', inFocus(JOB.id));
    choose('guest', NO_FOCUS_VIEW);
    const { result, rerender } = load('guest');
    rerender({ owner: 'user:a', ready: false, noFocusAvailable: false });
    act(() => result.current.restore());
    rerender({ owner: 'user:a', ready: true, noFocusAvailable: false });
    expect(result.current.view).toEqual(inFocus(JOB.id));
    expect(viewAfterLoad('guest')).toEqual(NO_FOCUS_VIEW);
  });
});
