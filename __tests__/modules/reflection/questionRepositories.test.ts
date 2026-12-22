import {
  localQuestionRepository,
  QUESTIONS_KEY,
  LEGACY_FIELDS_KEY,
  LEGACY_TITLES_KEY,
} from '@/modules/reflection/adapters/localQuestionRepository';
import { httpQuestionRepository } from '@/modules/reflection/adapters/httpQuestionRepository';
import {
  DEFAULT_QUESTION_TITLES,
  questionsFromLegacy,
  toCustomTitles,
  withOwnQuestionIds,
  withTitle,
} from '@/modules/reflection/domain/question';

const guestTitles = { ...DEFAULT_QUESTION_TITLES, whatWentWell: 'Wins today', customField_2_title: 'Reading?', customField_1_title: 'Exercise?' };
const stored = (key: string) => localStorage.getItem(key);

describe('localQuestionRepository', () => {
  beforeEach(() => localStorage.clear());

  it("A guest's questions move to the new shape on first load", async () => {
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(guestTitles));
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify(['customField_2', 'customField_1']));
    const titlesBefore = stored(LEGACY_TITLES_KEY);
    const fieldsBefore = stored(LEGACY_FIELDS_KEY);

    const first = await localQuestionRepository.load();

    expect(first).toEqual(questionsFromLegacy(guestTitles, ['customField_2', 'customField_1']));
    expect(JSON.parse(stored(QUESTIONS_KEY) as string)).toEqual({ v: 1, questions: first });
    // Loading never changes the old keys.
    expect(stored(LEGACY_TITLES_KEY)).toBe(titlesBefore);
    expect(stored(LEGACY_FIELDS_KEY)).toBe(fieldsBefore);

    // Second load: a no-op that reads the new key, even if the old keys change afterwards.
    const movedRaw = stored(QUESTIONS_KEY);
    localStorage.setItem(LEGACY_FIELDS_KEY, JSON.stringify([]));
    expect(await localQuestionRepository.load()).toEqual(first);
    expect(stored(QUESTIONS_KEY)).toBe(movedRaw);
  });

  it('gives a new guest the default questions', async () => {
    const questions = await localQuestionRepository.load();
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

    const questions = await localQuestionRepository.load();

    expect(toCustomTitles(questions)).toEqual({ ...DEFAULT_QUESTION_TITLES, whatWentWell: 'Wins today', customField_1_title: 'Exercise?' });
  });

  it('reads an unreadable old question list as no Own Questions', async () => {
    localStorage.setItem(LEGACY_TITLES_KEY, JSON.stringify(guestTitles));
    localStorage.setItem(LEGACY_FIELDS_KEY, 'not json');

    const questions = await localQuestionRepository.load();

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
      expect(toCustomTitles(await localQuestionRepository.load())).toEqual(DEFAULT_QUESTION_TITLES);
    } finally {
      setItem.mockRestore();
      jest.restoreAllMocks();
    }
  });

  it('saves the new key and mirrors the old keys', async () => {
    const questions = withTitle(withOwnQuestionIds(questionsFromLegacy(null, null), ['customField_1']), 'customField_1_title', 'Exercise?');

    await localQuestionRepository.save(questions);

    expect(JSON.parse(stored(QUESTIONS_KEY) as string)).toEqual({ v: 1, questions });
    expect(JSON.parse(stored(LEGACY_TITLES_KEY) as string)).toEqual({ ...DEFAULT_QUESTION_TITLES, customField_1_title: 'Exercise?' });
    expect(JSON.parse(stored(LEGACY_FIELDS_KEY) as string)).toEqual(['customField_1']);
    expect(await localQuestionRepository.load()).toEqual(questions);
  });
});

describe('httpQuestionRepository', () => {
  const questions = questionsFromLegacy({ whatWentWell: 'Wins today' }, ['customField_1']);
  const reply = (status: number, body: unknown) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

  it('loads the questions in order from GET /api/questions', async () => {
    global.fetch = jest.fn(() => reply(200, { questions: [...questions].reverse() })) as unknown as typeof fetch;

    expect(await httpQuestionRepository.load()).toEqual(questions);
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

    await httpQuestionRepository.save(questions);

    expect(global.fetch).toHaveBeenCalledWith('/api/questions', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions }),
    });
  });

  it('rejects a save the server refused', async () => {
    global.fetch = jest.fn(() => reply(400, { error: 'Invalid questions' })) as unknown as typeof fetch;
    await expect(httpQuestionRepository.save(questions)).rejects.toThrow();
  });
});
