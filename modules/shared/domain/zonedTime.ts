// Time in the user's own time zone (founder decision: never server time or UTC for the user's "day").
// Pure: uses only the built-in Intl API. No React, Next or Prisma.

export type WallClock = { year: number; month: number; day: number; hour?: number; minute?: number; second?: number; ms?: number };

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** The zone's wall clock at `epochMs`, as if it were UTC. */
function wallClockAsUtc(epochMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(new Date(epochMs));
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const wholeSeconds = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return wholeSeconds + (((epochMs % 1000) + 1000) % 1000);
}

/** Offset of the zone from UTC at that moment, in ms. */
function offsetAt(epochMs: number, timeZone: string): number {
  return wallClockAsUtc(epochMs, timeZone) - epochMs;
}

/** The moment a wall-clock time happens in the zone (two passes, so DST changes are handled). */
export function zonedToEpoch(wall: WallClock, timeZone: string): number {
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour ?? 0, wall.minute ?? 0, wall.second ?? 0, wall.ms ?? 0);
  const first = asUtc - offsetAt(asUtc, timeZone);
  return asUtc - offsetAt(first, timeZone);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Start of the day `YYYY-MM-DD` in the zone. */
export function zonedStartOfDay(date: string, timeZone: string): number {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error('Expected YYYY-MM-DD');
  return zonedToEpoch({ year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }, timeZone);
}

/** The calendar day after `YYYY-MM-DD`. */
export function nextDay(date: string): string {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error('Expected YYYY-MM-DD');
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1)).toISOString().slice(0, 10);
}

/** "Monday, 12/7/2026, 09:30:15 PM": the same shape as the history heading, in the zone. */
export function formatExportHeadingTime(epochMs: number, timeZone: string): string {
  return new Date(epochMs).toLocaleDateString('en-US', {
    timeZone,
    weekday: 'long', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

/** "2026.12.07.21.30" for file names, in the zone. */
export function zonedFilenameStamp(epochMs: number, timeZone: string): string {
  const wall = new Date(wallClockAsUtc(epochMs, timeZone));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${wall.getUTCFullYear()}.${pad(wall.getUTCMonth() + 1)}.${pad(wall.getUTCDate())}.${pad(wall.getUTCHours())}.${pad(wall.getUTCMinutes())}`;
}
