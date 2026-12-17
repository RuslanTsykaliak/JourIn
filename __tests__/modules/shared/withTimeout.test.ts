import { withTimeout } from '@/modules/shared/adapters/withTimeout';

const late = () => new Error('Too late');

describe('withTimeout', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('gives back the result and leaves no timer behind', async () => {
    let signal: AbortSignal | undefined;
    const result = await withTimeout(1000, async s => ((signal = s), 'done'), late);
    expect(result).toBe('done');
    expect(jest.getTimerCount()).toBe(0);
    expect(signal?.aborted).toBe(false);
  });

  it("passes on the request's own error and leaves no timer behind", async () => {
    await expect(withTimeout(1000, () => Promise.reject(new Error('Offline')), late)).rejects.toThrow('Offline');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rejects with the given error after the limit, even when the request ignores the signal', async () => {
    let signal: AbortSignal | undefined;
    const settled = jest.fn();
    const pending = withTimeout(1000, s => ((signal = s), new Promise(() => {})), late).catch(settled);

    await jest.advanceTimersByTimeAsync(999);
    expect(settled).not.toHaveBeenCalled();
    expect(signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    await pending;
    expect(settled).toHaveBeenCalledWith(new Error('Too late'));
    expect(signal?.aborted).toBe(true);
  });

  it('the given error wins over the abort error of the request', async () => {
    const pending = withTimeout(
      1000,
      signal => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('Aborted')))),
      late
    );
    const check = expect(pending).rejects.toThrow('Too late');
    await jest.advanceTimersByTimeAsync(1000);
    await check;
  });
});
