// Reflection domain: when was an entry written? Pure, the caller passes "now".

const MAX_CLOCK_AHEAD_MS = 5 * 60_000;
const EARLIEST_MS = Date.UTC(2020, 0, 1);

/** The time the browser reports, unless its clock is clearly wrong: then the arrival time, so it never blocks a save. */
export function resolveWrittenTime(timestamp: number, nowMs: number): number {
  return timestamp < EARLIEST_MS || timestamp > nowMs + MAX_CLOCK_AHEAD_MS ? nowMs : timestamp;
}
