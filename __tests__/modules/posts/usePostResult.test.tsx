import { act, renderHook } from '@testing-library/react';
import { usePostResult } from '@/modules/posts/ui/usePostResult';
import type { PostOutcome } from '@/modules/posts/domain/postState';
import type { PostWriter } from '@/modules/posts/ports/PostWriter';

const request = { entry: { whatWentWell: 'Win' }, customTitles: {}, promptTemplate: 'Write: {{journalEntries}}' };

function fakeWriter() {
  const answers: ((outcome: PostOutcome) => void)[] = [];
  const writer: PostWriter = { write: jest.fn(() => new Promise<PostOutcome>(resolve => answers.push(resolve))) };
  return { writer, answers };
}

describe('usePostResult', () => {
  it('asks the AI once when the same run is backed up twice and then saved', () => {
    const { writer } = fakeWriter();
    const { result } = renderHook(() => usePostResult('user:a', writer));
    act(() => {
      const run = result.current.open({ prompt: 'Write: Win', request, writes: true });
      result.current.backedUp(run, 'id-1');
      result.current.backedUp(run, 'id-1');
      result.current.saved(run, true, 'id-1');
    });
    expect(writer.write).toHaveBeenCalledTimes(1);
    expect(result.current.result?.post).toEqual({ kind: 'writing', failed: 0 });
  });

  it('a cancelled attempt does not count', async () => {
    const { writer, answers } = fakeWriter();
    const { result } = renderHook(() => usePostResult('user:a', writer));
    act(() => {
      const run = result.current.open({ prompt: 'Write: Win', request, writes: true });
      result.current.backedUp(run, 'id-1');
    });
    act(() => void result.current.open({ prompt: 'Write: Again', request, writes: true }));
    await act(async () => answers[0]({ kind: 'failed' }));
    expect(result.current.result?.post).toEqual({ kind: 'none' });
    expect((writer.write as jest.Mock).mock.calls[0][1].aborted).toBe(true);
  });

  it('a guest result never asks the AI', () => {
    const { writer } = fakeWriter();
    const { result } = renderHook(() => usePostResult('guest', writer));
    act(() => {
      const run = result.current.open({ prompt: 'Write: Win', request, writes: false });
      result.current.saved(run, true);
    });
    expect(writer.write).not.toHaveBeenCalled();
    expect(result.current.result?.prompt).toBe('Write: Win');
  });
});
