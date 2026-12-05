import {
  clearSubmittedAnswers,
  emptyAnswers,
  entryTitles,
  normalizeDraft,
  questionKeys,
  validateEntry,
  DEFAULT_QUESTION_KEYS,
  DEFAULT_QUESTION_TITLES,
  NEW_QUESTION_TITLE,
} from '@/modules/reflection/domain/entry';

describe('validateEntry', () => {
  it('rejects an entry with no answers', () => {
    expect(validateEntry(emptyAnswers(), DEFAULT_QUESTION_TITLES, [])).toEqual({ ok: false, reason: 'empty' });
  });

  it('accepts an answered default question', () => {
    expect(validateEntry({ ...emptyAnswers(), whatWentWell: 'Good day' }, DEFAULT_QUESTION_TITLES, [])).toEqual({ ok: true });
  });

  it('rejects an answer whose default question title was cleared', () => {
    const titles = { ...DEFAULT_QUESTION_TITLES, whatWentWell: '' };
    expect(validateEntry({ ...emptyAnswers(), whatWentWell: 'Good day' }, titles, [])).toEqual({
      ok: false,
      reason: 'missing-title',
      answer: 'Good day',
      questionKey: 'whatWentWell',
    });
  });

  it('rejects an answered extra question without a title', () => {
    const answers = { ...emptyAnswers(), customField_1: 'Ran 5k', customField_1_title: '  ' };
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES, ['customField_1'])).toMatchObject({ ok: false, reason: 'missing-title' });
  });

  it('ignores a titled extra question with no answer', () => {
    const answers = { ...emptyAnswers(), whatWentWell: 'x', customField_1: '', customField_1_title: 'Exercise?' };
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES, ['customField_1'])).toEqual({ ok: true });
  });

  it('ignores an answer left over from a question that is no longer on screen', () => {
    const answers = { ...emptyAnswers(), whatWentWell: 'x', customField_old: 'Last text field removal' };
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES, [])).toEqual({ ok: true });
  });

  it('does not count a leftover answer as an answer', () => {
    const answers = { ...emptyAnswers(), customField_old: 'Last text field removal' };
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES, [])).toEqual({ ok: false, reason: 'empty' });
  });

  it('accepts a new, never-renamed question once the draft is normalized', () => {
    const answers = normalizeDraft({ ...emptyAnswers(), customField_1: 'Ran 5k' }, ['customField_1']);
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES, ['customField_1'])).toEqual({ ok: true });
  });
});

describe('questionKeys', () => {
  it('lists the default questions, then the extra questions', () => {
    expect(questionKeys(['customField_1'])).toEqual([...DEFAULT_QUESTION_KEYS, 'customField_1']);
  });
});

describe('normalizeDraft', () => {
  it('drops answers and titles of questions that are not on screen', () => {
    const draft = {
      ...emptyAnswers(),
      whatWentWell: 'Kept',
      customField_1: 'Kept too',
      customField_1_title: 'Exercise?',
      customField_old: 'Gone',
      customField_old_title: 'Removed?',
    };
    expect(normalizeDraft(draft, ['customField_1'])).toEqual({
      ...emptyAnswers(),
      whatWentWell: 'Kept',
      customField_1: 'Kept too',
      customField_1_title: 'Exercise?',
    });
  });

  it('gives a new, never-renamed question the default title', () => {
    expect(normalizeDraft(emptyAnswers(), ['customField_1']).customField_1_title).toBe(NEW_QUESTION_TITLE);
  });

  it('keeps a title the user cleared, so it still counts as missing', () => {
    const answers = normalizeDraft({ ...emptyAnswers(), customField_1: 'Ran 5k', customField_1_title: '' }, ['customField_1']);
    expect(answers.customField_1_title).toBe('');
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES, ['customField_1'])).toEqual({
      ok: false,
      reason: 'missing-title',
      answer: 'Ran 5k',
      questionKey: 'customField_1',
    });
  });

  it('always includes every default question', () => {
    expect(normalizeDraft({ whatWentWell: 'x' } as never, [])).toEqual({ ...emptyAnswers(), whatWentWell: 'x' });
  });
});

describe('entryTitles', () => {
  it('copies extra question titles and answers into the stored titles', () => {
    const answers = { ...emptyAnswers(), customField_1: 'Ran 5k', customField_1_title: 'Exercise?' };
    expect(entryTitles(answers, DEFAULT_QUESTION_TITLES, ['customField_1'])).toMatchObject({
      whatWentWell: DEFAULT_QUESTION_TITLES.whatWentWell,
      customField_1_title: 'Exercise?',
      customField_1: 'Ran 5k',
    });
  });

  it('drops titles and answers of questions that are not on screen', () => {
    const answers = { ...emptyAnswers(), customField_old: 'Stale answer', customField_old_title: 'Stale question?' };
    const staleServerTitles = { ...DEFAULT_QUESTION_TITLES, customField_gone_title: 'Gone question?' };
    const titles = entryTitles(answers, staleServerTitles, []);
    expect(titles).toEqual(DEFAULT_QUESTION_TITLES);
  });
});

describe('clearSubmittedAnswers', () => {
  it('clears submitted answers and keeps question titles', () => {
    const submitted = { ...emptyAnswers(), whatWentWell: 'A', customField_1: 'B', customField_1_title: 'Q?' };
    const cleared = clearSubmittedAnswers(submitted, submitted);
    expect(cleared.whatWentWell).toBe('');
    expect(cleared.customField_1).toBeUndefined();
    expect(cleared.customField_1_title).toBe('Q?');
  });

  it('keeps text typed while the save was in flight', () => {
    const submitted = { ...emptyAnswers(), whatWentWell: 'A' };
    const current = { ...submitted, whatWentWell: 'A and more', nextStep: 'new' };
    const cleared = clearSubmittedAnswers(current, submitted);
    expect(cleared.whatWentWell).toBe('A and more');
    expect(cleared.nextStep).toBe('new');
  });
});
