// US046: where a question sits in the list, and when a default title counts as changed.
import {
  DEFAULT_QUESTION_TITLES,
  insertQuestionAfter,
  isDefaultQuestion,
  isDefaultTitle,
  mergeQuestionOrder,
} from '@/modules/reflection/domain/entry';

describe('mergeQuestionOrder', () => {
  it('keeps the saved order, then adds the missing questions on screen', () => {
    expect(mergeQuestionOrder(['c', 'a'], ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'b', 'd']);
    expect(mergeQuestionOrder([], ['a', 'b'])).toEqual(['a', 'b']);
  });

  it('keeps ids that are not on screen and drops duplicates', () => {
    expect(mergeQuestionOrder(['x', 'a', 'x', 'a'], ['a', 'b'])).toEqual(['x', 'a', 'b']);
  });
});

describe('insertQuestionAfter', () => {
  it('inserts directly after the given question without changing the input', () => {
    const order = ['a', 'b'];
    expect(insertQuestionAfter(order, 'a', 'new')).toEqual(['a', 'new', 'b']);
    expect(insertQuestionAfter(order, 'b', 'new')).toEqual(['a', 'b', 'new']);
    expect(order).toEqual(['a', 'b']);
  });

  it('appends when the given question is not in the order', () => {
    expect(insertQuestionAfter(['a', 'b'], 'gone', 'new')).toEqual(['a', 'b', 'new']);
  });
});

describe('default questions', () => {
  it('a title is the default only when it matches exactly', () => {
    expect(isDefaultTitle('whatWentWell', DEFAULT_QUESTION_TITLES.whatWentWell)).toBe(true);
    expect(isDefaultTitle('whatWentWell', `${DEFAULT_QUESTION_TITLES.whatWentWell} `)).toBe(false);
    expect(isDefaultTitle('whatWentWell', '')).toBe(false);
    expect(isDefaultTitle('whatWentWell', DEFAULT_QUESTION_TITLES.whatILearned)).toBe(false);
  });

  it('knows default questions from extra ones', () => {
    expect(isDefaultQuestion('nextStep')).toBe(true);
    expect(isDefaultQuestion('customField_1')).toBe(false);
  });
});
