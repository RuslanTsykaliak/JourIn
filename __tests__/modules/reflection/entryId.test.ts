import { isEntryId, newEntryId } from '@/modules/reflection/domain/entryId';
import { resolveWrittenTime } from '@/modules/reflection/domain/writtenTime';

describe('entry id', () => {
  it('is 8 hex characters of seconds, then the random bytes', () => {
    const id = newEntryId(0x6750a1b2 * 1000 + 999, Uint8Array.from([0, 1, 2, 0xab, 0xff, 5, 6, 7]));
    expect(id).toBe('6750a1b2000102abff050607');
    expect(isEntryId(id)).toBe(true);
  });

  it('stays valid when the device clock is absurd', () => {
    const bytes = new Uint8Array(8);
    expect(isEntryId(newEntryId(-5000, bytes))).toBe(true);
    expect(isEntryId(newEntryId(Number.MAX_SAFE_INTEGER, bytes))).toBe(true);
  });

  it.each([undefined, null, 5, '', 'abc', '6750A1B2000102ABFF050607', '6750a1b2000102abff050607\n'])('refuses %p', value => {
    expect(isEntryId(value)).toBe(false);
  });
});

describe('resolveWrittenTime', () => {
  const now = Date.parse('2026-12-16T21:20:00Z');
  it('keeps a past time and replaces impossible ones with the server time', () => {
    expect(resolveWrittenTime(now - 1_200_000, now)).toBe(now - 1_200_000);
    expect(resolveWrittenTime(now + 300_000, now)).toBe(now + 300_000);
    expect(resolveWrittenTime(now + 300_001, now)).toBe(now);
    expect(resolveWrittenTime(Date.UTC(2020, 0, 1) - 1, now)).toBe(now);
  });
});
