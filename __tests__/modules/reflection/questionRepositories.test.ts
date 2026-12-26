import {
  FOCUSES_KEY,
  localQuestionRepository,
  QUESTIONS_KEY,
  UNREADABLE_FOCUSES_PREFIX,
  LEGACY_FIELDS_KEY,
  LEGACY_TITLES_KEY,
  TEMPLATES_KEY,
} from '@/modules/reflection/adapters/localQuestionRepository';
import { httpQuestionRepository, QUESTION_SAVE_TIMEOUT_MS } from '@/modules/reflection/adapters/httpQuestionRepository';
import { focusChanges, withoutFocus, withTicks, type QuestionsAndFocuses } from '@/modules/reflection/domain/focus';
import { addTemplates, unusedTemplateQuestions } from '@/modules/reflection/domain/templates';
import {
  DEFAULT_QUESTION_TITLES,
  questionsFromLegacy,
  toCustomTitles,
  withOwnQuestionIds,
  withTitle,
} from '@/modules/reflection/domain/question';

/** Guests whose templates were added before, with none left. */
const withoutTemplates = () => localStorage.setItem(TEMPLATES_KEY, JSON.stringify({ v: 1, questions: [] }));
const guestTitles = { ...DEFAULT_QUESTION_TITLES, whatWentWell: 'Wins today', customField_2_title: 'Reading?', customField_1_title: 'Exercise?' };
const stored = (key: string) => localStorage.getItem(key);

describe('localQuestionRepository', () => {
  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
  });

  it("A guest's questions move to the new shape on first load", async () => {
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(guestTitles));
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify(['customField_2', 'customField_1']));
    const titlesBefore = stored(LEGACY_TITLES_KEY);
    const fieldsBefore = stored(LEGACY_FIELDS_KEY);

    const { questions: first, focuses } = await localQuestionRepository.load();
    expect(focuses).toEqual([]);

    expect(first).toEqual(questionsFromLegacy(guestTitles, ['customField_2', 'customField_1']));
    expect(JSON.parse(stored(QUESTIONS_KEY) as string)).toEqual({ v: 1, questions: first });
    // Loading never changes the old keys.
    expect(stored(LEGACY_TITLES_KEY)).toBe(titlesBefore);
    expect(stored(LEGACY_FIELDS_KEY)).toBe(fieldsBefore);

    // Second load: a no-op that reads the new key, even if the old keys change afterwards.
    const movedRaw = stored(QUESTIONS_KEY);
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify([]));
    expect(await localQuestionRepository.load()).toEqual({ questions: first, focuses: [] });
    expect(stored(QUESTIONS_KEY)).toBe(movedRaw);
  });

  it('gives a new guest the default questions', async () => {
    const { questions } = await localQuestionRepository.load();
    expect(toCustomTitles(questions)).toEqual(DEFAULT_QUESTION_TITLES);
  });

  it.each([
    ['bad JSON', 'not json'],
    ['another version', JSON.stringify({ v: 2, questions: questionsFromLegacy(null, null) })],
    ['a list without the Default Questions', JSON.stringify({ v: 1, questions: [] })],
    ['a broken question', JSON.stringify({ v: 1, questions: [...questionsFromLegacy(null, null), { id: 7 }] })],
  ])('moves again from the old keys when the new key is unreadable (%s)', async (_case, raw) => {
    localStorage.setItem(QUESTIONS_KEY, raw);
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(guestTitles));
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify(['customField_1']));

    const { questions } = await localQuestionRepository.load();

    expect(toCustomTitles(questions)).toEqual({ ...DEFAULT_QUESTION_TITLES, whatWentWell: 'Wins today', customField_1_title: 'Exercise?' });
  });

  it('reads an unreadable old question list as no Own Questions', async () => {
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(guestTitles));
    localStorage.setItem(LEGACY_FIELDS_KEY, 'not json');

    const { questions } = await localQuestionRepository.load();

    expect(questions.filter(q => !q.isDefault)).toEqual([]);
    expect(questions[0].title).toBe('Wins today');
  });

  it.each([
    ['the Own Question list is not JSON', LEGACY_FIELDS_KEY, 'not json'],
    ['the Own Question list is not a list', LEGACY_FIELDS_KEY, '{"a":1}'],
    ['the titles are not JSON', LEGACY_TITLES_KEY, 'not json'],
    ['the titles are a list', LEGACY_TITLES_KEY, '["x"]'],
  ])('does not move or count as complete when an old key is there but unreadable (%s)', (_case, key, raw) => {
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(guestTitles));
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify(['customField_1']));
    localStorage.setItem(key, raw);

    expect(localQuestionRepository.loadNow().complete).toBe(false);
    expect(stored(QUESTIONS_KEY)).toBeNull();
    expect(stored(key)).toBe(raw);
  });

  it('counts missing old keys as complete (a new guest)', () => {
    expect(localQuestionRepository.loadNow().complete).toBe(true);
    expect(stored(QUESTIONS_KEY)).not.toBeNull();
  });

  it('still shows the questions when the move cannot be written', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    try {
      expect(toCustomTitles((await localQuestionRepository.load()).questions)).toEqual(DEFAULT_QUESTION_TITLES);
    } finally {
      setItem.mockRestore();
      jest.restoreAllMocks();
    }
  });

  it('saves the new key and mirrors the old keys', async () => {
    const questions = withTitle(withOwnQuestionIds(questionsFromLegacy(null, null), ['customField_1']), 'customField_1_title', 'Exercise?');

    await localQuestionRepository.save({ questions, focuses: [] }, null);

    expect(JSON.parse(stored(QUESTIONS_KEY) as string)).toEqual({ v: 1, questions });
    expect(JSON.parse(stored(LEGACY_TITLES_KEY) as string)).toEqual({ ...DEFAULT_QUESTION_TITLES, customField_1_title: 'Exercise?' });
    expect(JSON.parse(stored(LEGACY_FIELDS_KEY) as string)).toEqual(['customField_1']);
    expect(await localQuestionRepository.load()).toEqual({ questions, focuses: [] });
  });
});

describe("a guest's focuses", () => {
  const CAREER = { id: 'focus_1', name: 'Career Capital' };
  const JOB = { id: 'focus_2', name: 'Job search' };
  const questions = questionsFromLegacy(null, ['customField_1']);
  const career: QuestionsAndFocuses = { questions: withTicks(questions, 'nextStep', [CAREER.id]), focuses: [CAREER] };
  const newCareer = { put: [CAREER], ticks: { nextStep: [CAREER.id] } };
  const backups = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(key => key.startsWith(UNREADABLE_FOCUSES_PREFIX));

  beforeEach(() => {
    localStorage.clear();
    withoutTemplates();
  });

  it("A guest's focuses are kept in the browser", async () => {
    await localQuestionRepository.save(career, newCareer);

    expect(await localQuestionRepository.load()).toEqual(career);
    expect(JSON.parse(stored(FOCUSES_KEY)!)).toEqual({ v: 1, focuses: [CAREER], ticks: { nextStep: [CAREER.id] } });
    // One source of truth: the question list itself holds no ticks.
    expect(JSON.parse(stored(QUESTIONS_KEY)!).questions).toEqual(questions);
  });

  it('An old tab saving questions keeps their focuses', async () => {
    await localQuestionRepository.save(career, newCareer);
    // What the US054 build writes: the whole question list, with no focuses.
    localStorage.setItem(QUESTIONS_KEY, JSON.stringify({ v: 1, questions: withTitle(questions, 'nextStep', 'Next?') }));

    expect(await localQuestionRepository.load()).toEqual({ ...career, questions: withTitle(career.questions, 'nextStep', 'Next?') });
  });

  it("a tab with an old list keeps another tab's focuses", async () => {
    await localQuestionRepository.save(career, newCareer);

    await localQuestionRepository.save({ questions, focuses: [] }, null);
    await localQuestionRepository.save(
      { questions: withTicks(questions, 'whatWentWell', [JOB.id]), focuses: [JOB] },
      { put: [JOB], ticks: { whatWentWell: [JOB.id] } }
    );

    expect(await localQuestionRepository.load()).toEqual({
      questions: withTicks(career.questions, 'whatWentWell', [JOB.id]),
      focuses: [CAREER, JOB],
    });
  });

  it('saves a deliberate untick', async () => {
    await localQuestionRepository.save(career, newCareer);
    await localQuestionRepository.save({ questions, focuses: [CAREER] }, { put: [], ticks: { nextStep: [] } });

    expect(await localQuestionRepository.load()).toEqual({ questions, focuses: [CAREER] });
  });

  it.each([
    ['bad JSON', 'not json'],
    ['another version', '{"v":2,"focuses":[],"ticks":{}}'],
    ['a broken focus', '{"v":1,"focuses":[{"id":7}],"ticks":{}}'],
  ])('keeps a copy of focuses that cannot be read before writing new ones (%s)', async (_case, raw) => {
    localStorage.setItem(FOCUSES_KEY, raw);

    expect((await localQuestionRepository.load()).focuses).toEqual([]);
    expect(stored(FOCUSES_KEY)).toBe(raw); // loading writes nothing
    await localQuestionRepository.save({ questions, focuses: [] }, null);
    expect(stored(FOCUSES_KEY)).toBe(raw);
    await localQuestionRepository.save(career, newCareer);

    expect(backups().map(stored)).toEqual([raw]);
    expect(await localQuestionRepository.load()).toEqual(career);
  });

  it('when the browser storage is full, the questions are saved and only the label is lost', async () => {
    const real = localStorage.setItem;
    const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === FOCUSES_KEY) throw new Error('QuotaExceededError');
      real(key, value);
    });
    const renamed = withTitle(career.questions, 'nextStep', 'Next?');
    try {
      expect(() => localQuestionRepository.saveNow({ ...career, questions: renamed }, newCareer)).toThrow('QuotaExceededError');
    } finally {
      setItem.mockRestore();
    }

    expect(JSON.parse(stored(QUESTIONS_KEY)!).questions).toEqual(withTitle(questions, 'nextStep', 'Next?'));
    expect(JSON.parse(stored(LEGACY_TITLES_KEY)!).nextStep).toBe('Next?');
    expect(stored(FOCUSES_KEY)).toBeNull();
  });

  it('a question ticked for a focus that is gone shows as having none', async () => {
    localStorage.setItem(FOCUSES_KEY, JSON.stringify({ v: 1, focuses: [], ticks: { nextStep: ['focus_gone'] } }));
    expect(await localQuestionRepository.load()).toEqual({ questions: questionsFromLegacy(null, null), focuses: [] });
  });
});

describe("a guest's Templates", () => {
  const MINE = { id: 'focus_1', name: 'Leadership' };
  const T1 = 'customField_template_careerCapital_1';
  const own = withTitle(questionsFromLegacy({ customField_1_title: 'Exercise?' }, ['customField_1']), 'nextStep', 'Next?');
  const mine: QuestionsAndFocuses = { questions: withTicks(own, 'customField_1', [MINE.id]), focuses: [MINE] };
  const all = addTemplates(mine);
  const { load, save } = localQuestionRepository;
  const storeMine = () => {
    localStorage.setItem(QUESTIONS_KEY, JSON.stringify({ v: 1, questions: own }));
    localStorage.setItem(FOCUSES_KEY, JSON.stringify({ v: 1, focuses: [MINE], ticks: { customField_1: [MINE.id], customField_other: [MINE.id] } }));
  };
  /** What a page does: saves the new list with what changed since it loaded. */
  const saveFrom = (loaded: QuestionsAndFocuses, next: QuestionsAndFocuses) => save(next, focusChanges(loaded, next));
  const snapshot = () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).map(key => [key, stored(key)]));
  const failOn = (failing: string) => {
    const real = localStorage.setItem;
    return jest.spyOn(localStorage, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === failing) throw new Error('QuotaExceededError');
      real(key, value);
    });
  };
  beforeEach(() => {
    localStorage.clear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('A guest gets the ready-made focuses in the browser', async () => {
    expect(await load()).toEqual(addTemplates({ questions: questionsFromLegacy(null, null), focuses: [] }));
    expect(JSON.parse(stored(QUESTIONS_KEY)!).questions).toHaveLength(5 + 56);
    expect(JSON.parse(stored(FOCUSES_KEY)!).focuses).toHaveLength(13);
    expect(JSON.parse(stored(TEMPLATES_KEY)!).questions).toHaveLength(56);
  });

  it("adds to a guest's own questions and focuses, and changes none of them", async () => {
    storeMine();
    expect(await load()).toEqual(all);
    expect(JSON.parse(stored(QUESTIONS_KEY)!).questions.slice(0, own.length)).toEqual(own);
    expect(JSON.parse(stored(FOCUSES_KEY)!).ticks).toMatchObject({ customField_1: [MINE.id], customField_other: [MINE.id] });
  });

  it('A second visit adds nothing', async () => {
    storeMine();
    await load();
    const before = snapshot();
    expect(await load()).toEqual(all);
    expect(snapshot()).toEqual(before);
  });

  it('A removed template question does not come back', async () => {
    storeMine();
    const loaded = await load();
    const without = { ...loaded, questions: loaded.questions.filter(q => q.id !== T1) };
    await saveFrom(loaded, without);
    expect(await load()).toEqual(without);
    // Another new tab still shows it and saves its whole list.
    await saveFrom(loaded, { ...loaded, questions: withTitle(loaded.questions, 'nextStep', 'Then?') });
    expect(await load()).toEqual({ ...without, questions: withTitle(without.questions, 'nextStep', 'Then?') });
  });

  it('A deleted template focus does not come back', async () => {
    await load();
    const saved = JSON.parse(stored(FOCUSES_KEY)!);
    localStorage.setItem(FOCUSES_KEY, JSON.stringify({ ...saved, focuses: saved.focuses.slice(1) }));
    const again = await load();
    expect(again.focuses).toHaveLength(12);
    expect(again.questions.find(q => q.id === T1)?.focuses).toEqual([]);
  });

  it('Two tabs opened together add the focuses once', async () => {
    storeMine();
    const [a, b] = await Promise.all([load(), load()]);
    expect(b).toEqual(a);
    await saveFrom(a, { ...a, questions: withTitle(a.questions, `${T1}_title`, 'My skill?') });
    await saveFrom(b, { ...b, questions: withTitle(b.questions, `${T1}_title`, 'My skill?') });
    expect(await load()).toEqual({ ...all, questions: withTitle(all.questions, `${T1}_title`, 'My skill?') });
  });

  it('An old tab saving questions keeps the ready-made focuses', async () => {
    storeMine();
    const loaded = await load();
    await saveFrom(loaded, { ...loaded, questions: withTitle(loaded.questions, `${T1}_title`, 'My skill?') });
    // A tab from before the release writes its own list, with one more question.
    const oldList = withOwnQuestionIds(own, ['customField_1', 'customField_2']);
    localStorage.setItem(QUESTIONS_KEY, JSON.stringify({ v: 1, questions: oldList }));

    const { questions, focuses } = await load();
    expect(focuses).toEqual(all.focuses);
    expect(questions.slice(0, oldList.length).map(q => q.id)).toEqual(oldList.map(q => q.id));
    const templates = (list: typeof questions) => list.filter(q => q.id.includes('template')).map(({ id, title, focuses }) => ({ id, title, focuses }));
    expect(templates(questions)).toEqual(templates(withTitle(all.questions, `${T1}_title`, 'My skill?')));
  });

  it.each([
    ['the questions', LEGACY_FIELDS_KEY, undefined],
    ['the focuses', FOCUSES_KEY, 'not json'],
    ['which templates were added', TEMPLATES_KEY, '{"v":2}'],
  ])('Nothing is added when the questions cannot be loaded (%s)', async (_case, key, raw) => {
    if (key !== LEGACY_FIELDS_KEY) storeMine();
    localStorage.setItem(key, raw ?? 'not json');
    const before = snapshot();
    const loaded = await load();
    expect(loaded.questions.some(q => q.id === T1)).toBe(false);
    expect(loaded.focuses.some(focus => focus.id.includes('template'))).toBe(false);
    expect(snapshot()).toEqual(before);
  });

  it.each([QUESTIONS_KEY, FOCUSES_KEY, TEMPLATES_KEY])('when storage is full at %s, the guest sees their own data and the next load makes no doubles', async key => {
    storeMine();
    const setItem = failOn(key);
    expect(await load()).toEqual(mine);
    setItem.mockRestore();
    // An edit in that page keeps working too.
    await saveFrom(mine, { ...mine, questions: withTitle(mine.questions, 'whatWentWell', 'Wins') });
    expect(await load()).toEqual({ ...all, questions: withTitle(all.questions, 'whatWentWell', 'Wins') });
  });

  it("a deleted focus takes its unused questions along, except one another tab changed", async () => {
    storeMine();
    const loaded = await load();
    const [focusId, T2, T3] = ['focus_template_careerCapital', T1.replace(/1$/, '2'), T1.replace(/1$/, '3')];
    const ids = unusedTemplateQuestions(loaded.questions, focusId);
    expect(ids).toEqual(expect.arrayContaining([T1, T2, T3]));
    // Another tab renames one and puts one in another focus; this one still has the old list.
    await saveFrom(loaded, { ...loaded, questions: withTitle(withTicks(loaded.questions, T2, [focusId, MINE.id]), `${T1}_title`, 'My skill?') });
    const without = withoutFocus(loaded, focusId);
    await saveFrom(loaded, { ...without, questions: without.questions.filter(q => !ids.includes(q.id)) });

    const { questions, focuses } = await load();
    expect(focuses).toEqual(without.focuses);
    expect(questions.find(q => q.id === T1)).toMatchObject({ title: 'My skill?', focuses: [] });
    expect(questions.find(q => q.id === T2)?.focuses).toEqual([MINE.id]);
    expect(questions.some(q => q.id === T3)).toBe(false);
  });

  it('a removal that could not be stored goes with the next save', async () => {
    const loaded = await load();
    const without = { ...loaded, questions: loaded.questions.filter(q => q.id !== T1) };
    const setItem = failOn(TEMPLATES_KEY);
    await expect(saveFrom(loaded, without)).rejects.toThrow('QuotaExceededError');
    setItem.mockRestore();
    await saveFrom(loaded, without);
    expect(await load()).toEqual(without);
  });
});

describe('a guest renames and deletes focuses', () => {
  const CAREER = { id: 'focus_1', name: 'Career Capital' };
  const JOB = { id: 'focus_2', name: 'Job search' };
  const data: QuestionsAndFocuses = {
    questions: withTicks(withTicks(questionsFromLegacy(null, null), 'whatWentWell', [CAREER.id, JOB.id]), 'nextStep', [JOB.id]),
    focuses: [CAREER, JOB],
  };
  const save = (base: QuestionsAndFocuses, next: QuestionsAndFocuses) => localQuestionRepository.save(next, focusChanges(base, next));
  beforeEach(async () => {
    localStorage.clear();
    withoutTemplates();
    await save({ ...data, questions: questionsFromLegacy(null, null), focuses: [] }, data);
  });

  it('A renamed and a deleted focus stay that way after a reload', async () => {
    const renamed = { ...data, focuses: [CAREER, { ...JOB, name: 'New job' }] };
    await save(data, renamed);
    expect(await localQuestionRepository.load()).toEqual(renamed);
    const without = withoutFocus(renamed, JOB.id);
    await save(renamed, without);
    expect(await localQuestionRepository.load()).toEqual(without);
    await save(without, withoutFocus(without, CAREER.id));
    expect(await localQuestionRepository.load()).toEqual({ questions: questionsFromLegacy(null, null), focuses: [] });
  });

  it('another tab that still shows a deleted focus does not bring it back', async () => {
    const without = withoutFocus(data, JOB.id);
    await save(data, without);
    await save(data, { questions: withTicks(data.questions, 'whatILearned', [JOB.id]), focuses: [CAREER, { ...JOB, name: 'New job' }] });
    expect(await localQuestionRepository.load()).toEqual(without);
  });
});

describe('httpQuestionRepository', () => {
  const questions = questionsFromLegacy({ whatWentWell: 'Wins today' }, ['customField_1']);
  const reply = (status: number, body: unknown) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

  it('loads the questions in order from GET /api/questions', async () => {
    global.fetch = jest.fn(() => reply(200, { questions: [...questions].reverse() })) as unknown as typeof fetch;

    expect(await httpQuestionRepository.load()).toEqual({ questions, focuses: [] }); // an older server sends no focuses
    expect(global.fetch).toHaveBeenCalledWith('/api/questions');
  });

  it.each([
    ['an error status', () => reply(500, {})],
    ['no question list', () => reply(200, { customTitles: {} })],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('rejects the load on %s', async (_case, respond) => {
    global.fetch = jest.fn(respond) as unknown as typeof fetch;
    await expect(httpQuestionRepository.load()).rejects.toThrow();
  });

  it('saves with PUT /api/questions and a {questions} body', async () => {
    global.fetch = jest.fn(() => reply(200, { questions })) as unknown as typeof fetch;

    await httpQuestionRepository.save({ questions, focuses: [] }, null);

    expect(global.fetch).toHaveBeenCalledWith('/api/questions', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions }),
      signal: expect.any(AbortSignal),
    });
  });

  it('sends focus changes only when there are some', async () => {
    global.fetch = jest.fn(() => reply(200, {})) as unknown as typeof fetch;
    const changes = { put: [{ id: 'focus_1', name: 'Career Capital' }], ticks: { nextStep: ['focus_1'] } };

    await httpQuestionRepository.save({ questions, focuses: [] }, changes);

    expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toEqual({ questions, focusChanges: changes });
  });

  it('says for which account the questions were loaded', async () => {
    global.fetch = jest.fn(() => reply(200, {})) as unknown as typeof fetch;
    await httpQuestionRepository.save({ questions, focuses: [] }, null, 'user-1');
    expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toEqual({ questions, expectedUserId: 'user-1' });
  });

  it('gives up on a save that never answers, so the next one can start', async () => {
    jest.useFakeTimers();
    try {
      global.fetch = jest.fn(() => new Promise(() => {})) as unknown as typeof fetch;
      const saved = expect(httpQuestionRepository.save({ questions, focuses: [] }, null)).rejects.toThrow('in time');
      jest.advanceTimersByTime(QUESTION_SAVE_TIMEOUT_MS);
      await saved;
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects a save the server refused', async () => {
    global.fetch = jest.fn(() => reply(400, { error: 'Invalid questions' })) as unknown as typeof fetch;
    await expect(httpQuestionRepository.save({ questions, focuses: [] }, null)).rejects.toThrow();
  });
});
