import { clearSubmittedAnswers, emptyAnswers, entryTitles, validateEntry, DEFAULT_QUESTION_TITLES } from '@/modules/reflection/domain/entry';

describe('validateEntry', () => {
  it('rejects an entry with no answers', () => {
    expect(validateEntry(emptyAnswers(), DEFAULT_QUESTION_TITLES)).toEqual({ ok: false, reason: 'empty' });
  });

  it('accepts an answered default question', () => {
    expect(validateEntry({ ...emptyAnswers(), whatWentWell: 'Good day' }, DEFAULT_QUESTION_TITLES)).toEqual({ ok: true });
  });

  it('rejects an answer whose default question title was cleared', () => {
    const titles = { ...DEFAULT_QUESTION_TITLES, whatWentWell: '' };
    expect(validateEntry({ ...emptyAnswers(), whatWentWell: 'Good day' }, titles)).toEqual({
      ok: false,
      reason: 'missing-title',
      answer: 'Good day',
    });
  });

  it('rejects an answered extra question without a title', () => {
    const answers = { ...emptyAnswers(), customField_1: 'Ran 5k', customField_1_title: '  ' };
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES)).toMatchObject({ ok: false, reason: 'missing-title' });
  });

  it('ignores a titled extra question with no answer', () => {
    const answers = { ...emptyAnswers(), whatWentWell: 'x', customField_1: '', customField_1_title: 'Exercise?' };
    expect(validateEntry(answers, DEFAULT_QUESTION_TITLES)).toEqual({ ok: true });
  });
});

describe('entryTitles', () => {
  it('copies extra question titles and answers into the stored titles', () => {
    const answers = { ...emptyAnswers(), customField_1: 'Ran 5k', customField_1_title: 'Exercise?' };
    expect(entryTitles(answers, DEFAULT_QUESTION_TITLES)).toMatchObject({
      whatWentWell: DEFAULT_QUESTION_TITLES.whatWentWell,
      customField_1_title: 'Exercise?',
      customField_1: 'Ran 5k',
    });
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
