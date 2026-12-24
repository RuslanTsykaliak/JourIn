// US055: what the page keeps, sends and remembers about focuses.
import { act, renderHook } from '@testing-library/react';
import { QUESTION_SAVE_DELAY_MS, useQuestions, type SessionStatus } from '@/modules/reflection/ui/useQuestions';
import { useOpenFocus } from '@/modules/reflection/ui/useOpenFocus';
import { localQuestionRepository } from '@/modules/reflection/adapters/localQuestionRepository';
import { ALL_VIEW, type FocusChanges, type FocusView, type QuestionsAndFocuses } from '@/modules/reflection/domain/focus';
import { questionsFromLegacy } from '@/modules/reflection/domain/question';

const CAREER = { id: 'focus_1', name: 'Career Capital' };
const JOB = { id: 'focus_2', name: 'Job search' };

type Save = { data: QuestionsAndFocuses; changes: FocusChanges | null; finish: (ok?: boolean) => Promise<void> };
let saves: Save[];
const server = {
  load: jest.fn(),
  save: (data: QuestionsAndFocuses, changes: FocusChanges | null) =>
    new Promise<void>((resolve, reject) => {
      saves.push({
        data,
        changes,
        finish: (ok = true) => act(async () => (ok ? resolve() : reject(new Error('offline')))),
      });
    }),
};
const repositories = { server, browser: localQuestionRepository };

const render = (status: SessionStatus) =>
  renderHook(({ status }: { status: SessionStatus }) => useQuestions(status, repositories), { initialProps: { status } });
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
  beforeEach(() => localStorage.clear());
  const open = (owner: string | null, focuses = [CAREER, JOB]) => {
    const hook = renderHook(() => useOpenFocus(owner, focuses));
    act(() => hook.result.current.restore());
    return hook.result;
  };

  const inFocus = (focusId: string): FocusView => ({ kind: 'focus', focusId });
  const choose = (owner: string, view: FocusView) => {
    const result = open(owner);
    act(() => result.current.open(view));
  };

  it('remembers the open focus per person', () => {
    choose('guest', inFocus(CAREER.id));
    choose('user:a', inFocus(JOB.id));
    expect(open('guest').current.view).toEqual(inFocus(CAREER.id));
    expect(open('user:a').current.view).toEqual(inFocus(JOB.id));
    expect(open('user:b').current.view).toEqual(ALL_VIEW);
    choose('guest', ALL_VIEW);
    expect(open('guest').current.view).toEqual(ALL_VIEW);
  });

  it('opens in All when the remembered focus is gone, and loading writes nothing', () => {
    localStorage.setItem('jourin_open_focus:guest', 'focus_gone');
    expect(open('guest').current.view).toEqual(ALL_VIEW);
    expect(localStorage.getItem('jourin_open_focus:guest')).toBe('focus_gone');
  });
});
