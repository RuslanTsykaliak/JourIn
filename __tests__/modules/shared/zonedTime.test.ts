import {
  formatExportHeadingTime,
  isValidTimeZone,
  nextDay,
  zonedFilenameStamp,
  zonedStartOfDay,
  zonedToEpoch,
} from '@/modules/shared/domain/zonedTime';

describe('zonedTime', () => {
  it('accepts IANA zones and refuses anything else', () => {
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('turns a wall-clock time in a zone into the exact moment', () => {
    expect(zonedToEpoch({ year: 2026, month: 12, day: 7, hour: 10 }, 'America/New_York')).toBe(Date.UTC(2026, 11, 7, 15));
    expect(zonedToEpoch({ year: 2026, month: 7, day: 1, hour: 10 }, 'America/New_York')).toBe(Date.UTC(2026, 6, 1, 14));
    expect(zonedToEpoch({ year: 2026, month: 12, day: 7, hour: 10, minute: 30 }, 'Asia/Kolkata')).toBe(Date.UTC(2026, 11, 7, 5));
  });

  it('handles DST days', () => {
    // New York springs forward on 2026-03-08 at 02:00 → 03:00 and falls back on 2026-11-01.
    expect(zonedStartOfDay('2026-03-08', 'America/New_York')).toBe(Date.UTC(2026, 2, 8, 5));
    expect(zonedStartOfDay('2026-03-09', 'America/New_York')).toBe(Date.UTC(2026, 2, 9, 4));
    expect(zonedStartOfDay('2026-11-01', 'America/New_York')).toBe(Date.UTC(2026, 10, 1, 4));
    expect(zonedStartOfDay('2026-11-02', 'America/New_York')).toBe(Date.UTC(2026, 10, 2, 5));
    expect(zonedToEpoch({ year: 2026, month: 3, day: 8, hour: 12 }, 'America/New_York')).toBe(Date.UTC(2026, 2, 8, 16));
    // Just after the jump: the offset at the first guess (still EST) is wrong, the second pass fixes it.
    expect(zonedToEpoch({ year: 2026, month: 3, day: 8, hour: 3, minute: 30 }, 'America/New_York')).toBe(Date.UTC(2026, 2, 8, 7, 30));
  });

  it('adds one calendar day to a YYYY-MM-DD date', () => {
    expect(nextDay('2026-12-31')).toBe('2027-01-01');
    expect(nextDay('2028-02-28')).toBe('2028-02-29');
  });

  it('formats the export heading and the file name in the zone', () => {
    const at = Date.UTC(2026, 11, 8, 2, 30, 15); // 9:30:15 PM on Monday 12/7 in New York
    expect(formatExportHeadingTime(at, 'America/New_York')).toBe('Monday, 12/7/2026, 09:30:15 PM');
    expect(formatExportHeadingTime(at, 'UTC')).toBe('Tuesday, 12/8/2026, 02:30:15 AM');
    expect(zonedFilenameStamp(at, 'America/New_York')).toBe('2026.12.07.21.30');
    expect(zonedFilenameStamp(Date.UTC(2026, 0, 2, 0, 5), 'UTC')).toBe('2026.01.02.00.05');
  });
});
