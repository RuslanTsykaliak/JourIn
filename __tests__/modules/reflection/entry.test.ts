import {
  clearSubmittedAnswers,
  emptyAnswers,
  entryTitles,
  hasAnswer,
  normalizeDraft,
  onlyAnswered,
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

describe('hasAnswer', () => {
  it('is true only for a non-blank answer', () => {
    const answers = { ...emptyAnswers(), whatWentWell: 'x', nextStep: '  \n', customField_1: 'Ran' };
    expect(hasAnswer(answers, 'whatWentWell')).toBe(true);
    expect(hasAnswer(answers, 'customField_1')).toBe(true);
    expect(hasAnswer(answers, 'nextStep')).toBe(false);
    expect(hasAnswer(answers, 'whatILearned')).toBe(false);
    expect(hasAnswer(answers, 'customField_missing')).toBe(false);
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
  it('keeps the titles of the answered questions only, and never an answer', () => {
    const answers = {
      ...emptyAnswers(), whatWentWell: 'Shipped it', nextStep: ' \n',
      customField_1: 'Ran 5k', customField_1_title: 'Exercise?', customField_2_title: 'Reading?',
    };
    expect(entryTitles(answers, { ...DEFAULT_QUESTION_TITLES, whatWentWell: 'Wins' }, ['customField_1', 'customField_2'])).toEqual({
      whatWentWell: 'Wins',
      customField_1_title: 'Exercise?',
    });
  });

  it('drops titles and answers of questions that are not on screen', () => {
    const answers = { ...emptyAnswers(), nextStep: 'Apply', customField_old: 'Stale answer', customField_old_title: 'Stale question?' };
    const staleServerTitles = { ...DEFAULT_QUESTION_TITLES, customField_gone_title: 'Gone question?' };
    const titles = entryTitles(answers, staleServerTitles, []);
    expect(titles).toEqual({ nextStep: DEFAULT_QUESTION_TITLES.nextStep });
  });
});

describe('onlyAnswered', () => {
  it('A new entry stores only the answered questions', () => {
    const answers = {
      ...emptyAnswers(), nextStep: 'Apply', whatILearned: '  ',
      customField_1: 'Ran 5k', customField_1_title: 'Exercise?',
      customField_2: ' \n', customField_2_title: 'Reading?', customField_3_title: 'Never touched?',
    };
    const before = JSON.stringify(answers);
    // The default questions stay as '', so {{whatILearned}} in the user's own post template still becomes empty.
    expect(onlyAnswered(answers)).toEqual({
      ...emptyAnswers(), nextStep: 'Apply', customField_1: 'Ran 5k', customField_1_title: 'Exercise?',
    });
    expect(JSON.stringify(answers)).toBe(before);
  });

  it('keeps an answer exactly as written', () => {
    expect(onlyAnswered({ ...emptyAnswers(), nextStep: '  Apply \n' }).nextStep).toBe('  Apply \n');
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

  // US022: after a save, keep only the text typed after Submit.
  const submittedFix = { ...emptyAnswers(), whatWentWell: 'Shipped the fix' };
  const afterSave = (current: string, submitted = submittedFix) =>
    clearSubmittedAnswers({ ...submitted, whatWentWell: current }, submitted).whatWentWell;

  it('text appended during a save keeps only the new part', () => {
    expect(afterSave('Shipped the fix. Also wrote tests')).toBe('. Also wrote tests');
  });

  it('text edited in the middle during a save is kept whole', () => {
    expect(afterSave('Shipped the big fix')).toBe('Shipped the big fix');
  });

  it('an unchanged field is cleared after a save', () => {
    expect(afterSave('Shipped the fix')).toBe('');
  });

  it('trims the leading spaces and new lines of the appended text', () => {
    expect(afterSave('Shipped the fix\n\nnext')).toBe('next');
  });

  it('clears a field where only spaces were appended', () => {
    expect(afterSave('Shipped the fix ')).toBe('');
  });

  // US028: keep the new text on its own only when it starts a new word.
  const afterSaveOf = (submitted: string, current: string) =>
    afterSave(current, { ...emptyAnswers(), whatWentWell: submitted });

  it('text continuing the last word keeps the whole field', () => {
    expect(afterSaveOf('fix', 'fixes')).toBe('fixes');
  });

  it('text starting a new word keeps only the new part', () => {
    expect(afterSaveOf('Shipped the fix', 'Shipped the fix and tests')).toBe('and tests');
  });

  it('text after submitted punctuation keeps only the new part', () => {
    expect(afterSaveOf('Shipped the fix.', 'Shipped the fix.Also tests')).toBe('Also tests');
  });

  it('treats an apostrophe or a hyphen as part of the word', () => {
    expect(afterSaveOf('don', "don't")).toBe("don't");
    expect(afterSaveOf('don', 'don’t')).toBe('don’t');
    expect(afterSaveOf('well', 'well-being')).toBe('well-being');
  });

  it('keeps the whole field when a decomposed accent continues the last word', () => {
    // "e" followed by U+0301 COMBINING ACUTE ACCENT, as some keyboards type "é".
    expect(afterSaveOf('cafe', 'cafe\u0301 ok')).toBe('cafe\u0301 ok');
  });

  it('keeps the whole field when a number continues after a decimal point or comma', () => {
    expect(afterSaveOf('Released v1.', 'Released v1.2')).toBe('Released v1.2');
    expect(afterSaveOf('Ran 3.', 'Ran 3.5 km')).toBe('Ran 3.5 km');
    expect(afterSaveOf('Paid 3,', 'Paid 3,50')).toBe('Paid 3,50');
  });

  it('keeps only the new part when a word, not a number, follows a number and a period', () => {
    expect(afterSaveOf('Ran 3.', 'Ran 3.Then rested')).toBe('Then rested');
    expect(afterSaveOf('Ran 3.', 'Ran 3. Then rested')).toBe('Then rested');
    expect(afterSaveOf('Shipped the fix.', 'Shipped the fix.2 more')).toBe('2 more');
  });

  it('keeps the added text on its own when the submitted text ends with a space', () => {
    expect(afterSaveOf('Shipped the fix ', 'Shipped the fix and tests')).toBe('and tests');
  });

  it('keeps the whole field when a number or accented word continues', () => {
    expect(afterSaveOf('Ran 5', 'Ran 5k')).toBe('Ran 5k');
    expect(afterSaveOf('caf', 'café')).toBe('café');
  });

  it('keeps text typed into a field that was empty at submit', () => {
    const submitted = { ...emptyAnswers(), whatWentWell: 'A' };
    expect(clearSubmittedAnswers({ ...submitted, nextStep: 'new' }, submitted).nextStep).toBe('new');
  });

  it('keeps the whole text when something was inserted before the submitted text', () => {
    expect(afterSave('Today: Shipped the fix')).toBe('Today: Shipped the fix');
  });

  it('applies the same rule to extra questions and Time Journaling, and keeps titles', () => {
    const submitted = { ...emptyAnswers(), timeJournaling: '9:00 focus', customField_1: 'Ran', customField_1_title: 'Q?' };
    const current = { ...submitted, timeJournaling: '9:00 focus\n10:00 email', customField_1: 'Ran 5k' };
    const cleared = clearSubmittedAnswers(current, submitted);
    expect(cleared.timeJournaling).toBe('10:00 email');
    expect(cleared.customField_1).toBe('5k');
    expect(cleared.customField_1_title).toBe('Q?');
  });
});
