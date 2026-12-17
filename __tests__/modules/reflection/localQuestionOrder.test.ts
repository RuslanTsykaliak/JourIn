import { loadQuestionOrder, saveQuestionOrder } from '@/modules/reflection/adapters/localQuestionOrder';

const KEY = 'jourin_dnd_order';

describe('localQuestionOrder', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it('saves and loads the order', () => {
    saveQuestionOrder(['b', 'a']);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(['b', 'a']);
    expect(loadQuestionOrder()).toEqual(['b', 'a']);
  });

  it.each([['missing', null], ['corrupt', '[oops'], ['an object', '{}'], ['null', 'null'], ['a string', '"a"']])(
    'a saved order that is %s loads as empty',
    (_name, stored) => {
      if (stored !== null) localStorage.setItem(KEY, stored);
      expect(loadQuestionOrder()).toEqual([]);
    }
  );

  it('drops values that are not strings', () => {
    localStorage.setItem(KEY, JSON.stringify(['a', 1, null, { id: 'x' }, 'b']));
    expect(loadQuestionOrder()).toEqual(['a', 'b']);
  });

  it('a failed write does not throw', () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const setItem = jest.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => saveQuestionOrder(['a'])).not.toThrow();
    expect(setItem).toHaveBeenCalled();
  });
});
