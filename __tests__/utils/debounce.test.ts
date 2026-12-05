import { debounce } from '../../app/utils/debounce';

describe('debounce', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('flush runs the pending call immediately, once, with the latest arguments', () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 500);
    debounced('a');
    debounced('b');
    debounced.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('b');
    jest.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('flush does nothing when no call is pending', () => {
    const fn = jest.fn();
    const debounced = debounce(fn, 500);
    debounced.flush();
    debounced('a');
    debounced.cancel();
    debounced.flush();
    expect(fn).not.toHaveBeenCalled();
  });
});
