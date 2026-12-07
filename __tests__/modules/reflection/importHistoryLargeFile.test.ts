import { importHistory } from '@/modules/reflection/application/importHistory';
import { decodeHistory } from '@/modules/reflection/domain/markdownCodec';

jest.mock('@/modules/reflection/domain/markdownCodec', () => ({ decodeHistory: jest.fn() }));

it('handles a file with very many entries without overflowing the call stack', async () => {
  const count = 500_000; // far more than Math.min(...array) accepts as arguments
  const entries = Array.from({ length: count }, (_, i) => ({ at: 1_000_000 + i * 1000, answers: [] }));
  (decodeHistory as jest.Mock).mockReturnValue({ entries, failed: 0, headingsFound: count });
  const listBetween = jest.fn().mockRejectedValue(new Error('stop after the range is computed'));

  await expect(importHistory({ listBetween, create: jest.fn() }, { text: '', tz: 'UTC', userId: 'u1' })).rejects.toThrow(
    'stop after the range is computed'
  );
  expect(listBetween).toHaveBeenCalledWith('u1', new Date(1_000_000 - 1000), new Date(1_000_000 + (count - 1) * 1000 + 1000));
});
