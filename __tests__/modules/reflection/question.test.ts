import {
  DEFAULT_QUESTION_KEYS,
  DEFAULT_QUESTION_TITLES,
  NEW_QUESTION_TITLE,
  exceedsQuestionCaps,
  inOrder,
  isMoved,
  ownQuestionIds,
  questionsFromLegacy,
  sameQuestionTitle,
  strayTitleKeys,
  toCustomTitles,
  withOwnQuestionIds,
  withTitle,
  type Question,
} from '@/modules/reflection/domain/question';
import * as entry from '@/modules/reflection/domain/entry';

const legacyTitles = {
  ...DEFAULT_QUESTION_TITLES,
  whatWentWell: 'Wins today',
  nextStep: '',
  customField_2_title: 'Reading?',
  customField_1_title: 'Exercise?',
};

describe('Question shape', () => {
  it('Moved questions keep their titles and order', () => {
    const questions = questionsFromLegacy(legacyTitles, ['customField_2', 'customField_1']);

    expect(questions).toEqual([
      { id: 'whatWentWell', title: 'Wins today', isDefault: true, order: 0, focuses: [] },
      { id: 'whatILearned', title: 'What did I learn today?', isDefault: true, order: 1, focuses: [] },
      { id: 'whatWouldDoDifferently', title: 'What would I do differently?', isDefault: true, order: 2, focuses: [] },
      { id: 'nextStep', title: '', isDefault: true, order: 3, focuses: [] },
      { id: 'timeJournaling', title: 'Time Journaling', isDefault: true, order: 4, focuses: [] },
      { id: 'customField_2', title: 'Reading?', isDefault: false, order: 5, focuses: [] },
      { id: 'customField_1', title: 'Exercise?', isDefault: false, order: 6, focuses: [] },
    ]);
    // Read back in the old shape, the user has exactly the questions they had.
    expect(toCustomTitles(questions)).toEqual(legacyTitles);
    expect(ownQuestionIds(questions)).toEqual(['customField_2', 'customField_1']);
  });

  it('gives the default titles when nothing was saved, and a new Own Question its first title', () => {
    const questions = questionsFromLegacy(null, ['customField_1']);

    expect(toCustomTitles(questions)).toEqual({ ...DEFAULT_QUESTION_TITLES, customField_1_title: NEW_QUESTION_TITLE });
  });

  it('drops non-string and repeated ids, and ignores orphan and stray title keys', () => {
    const titles = { whatWentWell: 'Wins', customField_old_title: 'Old?', theme: 'dark', customField_1_title: 'Exercise?' };
    const questions = questionsFromLegacy(titles, ['customField_1', 7, 'customField_1', null, 'whatWentWell']);

    expect(questions.map(q => q.id)).toEqual([...DEFAULT_QUESTION_KEYS, 'customField_1']);
    expect(toCustomTitles(questions)).not.toHaveProperty('customField_old_title');
    expect(toCustomTitles(questions)).not.toHaveProperty('theme');
    expect(strayTitleKeys(titles)).toBe(1);
    expect(strayTitleKeys(null)).toBe(0);
  });

  it('reads a list that is not a list as no Own Questions', () => {
    expect(ownQuestionIds(questionsFromLegacy('not json', 'not json'))).toEqual([]);
  });

  it('counts a list as moved only when it holds every Default Question', () => {
    expect(isMoved(questionsFromLegacy(null, null))).toBe(true);
    expect(isMoved([])).toBe(false);
    expect(isMoved(undefined)).toBe(false);
    expect(isMoved(questionsFromLegacy(null, null).slice(1))).toBe(false);
  });

  it('keeps titles and focuses of kept Own Questions when the list changes', () => {
    const start = questionsFromLegacy(legacyTitles, ['customField_1', 'customField_2']);
    const withFocus = start.map(q => (q.id === 'customField_2' ? { ...q, focuses: ['f1'] } : q));

    const next = withOwnQuestionIds(withFocus, ['customField_2', 'customField_3']);

    expect(next.slice(5)).toEqual([
      { id: 'customField_2', title: 'Reading?', isDefault: false, order: 5, focuses: ['f1'] },
      { id: 'customField_3', title: NEW_QUESTION_TITLE, isDefault: false, order: 6, focuses: [] },
    ]);
    expect(next.slice(0, 5)).toEqual(start.slice(0, 5));
  });

  it('renames a Default Question by its key and an Own Question by `<id>_title`', () => {
    const start = questionsFromLegacy(null, ['customField_1']);

    const renamed = withTitle(withTitle(start, 'whatWentWell', ''), 'customField_1_title', 'Exercise?');

    expect(toCustomTitles(renamed)).toMatchObject({ whatWentWell: '', customField_1_title: 'Exercise?' });
    expect(withTitle(start, 'customField_9_title', 'Unknown')).toBe(start);
    expect(withTitle(start, 'whatWentWell_title', 'Not a key')).toBe(start);
  });

  it('sorts by order', () => {
    const [a, b] = questionsFromLegacy(null, null);
    expect(inOrder([b, a])).toEqual([a, b]);
  });

  it('compares titles ignoring case and spaces', () => {
    expect(sameQuestionTitle('  Exercise   today? ', 'exercise TODAY?')).toBe(true);
    expect(sameQuestionTitle('Exercise?', 'Reading?')).toBe(false);
  });

  it('knows the caps of the questions route', () => {
    const ok = questionsFromLegacy(null, ['customField_1']);
    const badId: Question[] = [...ok, { id: 'bad id!', title: 'x', isDefault: false, order: 9, focuses: [] }];
    const longTitle = withTitle(ok, 'customField_1_title', 'x'.repeat(20_001));

    expect(exceedsQuestionCaps(ok)).toBe(false);
    expect(exceedsQuestionCaps(badId)).toBe(true);
    expect(exceedsQuestionCaps(longTitle)).toBe(true);
  });

  it('entry.ts still exports the question constants', () => {
    expect(entry.DEFAULT_QUESTION_KEYS).toBe(DEFAULT_QUESTION_KEYS);
    expect(entry.DEFAULT_QUESTION_TITLES).toBe(DEFAULT_QUESTION_TITLES);
    expect(entry.NEW_QUESTION_TITLE).toBe(NEW_QUESTION_TITLE);
  });
});
