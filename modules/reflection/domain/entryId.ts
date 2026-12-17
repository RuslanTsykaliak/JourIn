// Reflection domain: the id an entry gets in the browser. No React, Next, Prisma or browser APIs here.

/** Shaped like a MongoDB ObjectId, so it can be stored as the entry's _id. */
const ENTRY_ID = /^[0-9a-f]{24}$/;

export const isEntryId = (value: unknown): value is string => typeof value === 'string' && ENTRY_ID.test(value);

/** Random bytes newEntryId needs. */
export const ENTRY_ID_RANDOM_BYTES = 8;

/** 8 hex characters of seconds, then 16 random ones. The same id goes with every retry of an entry. */
export function newEntryId(nowMs: number, randomBytes: Uint8Array): string {
  const seconds = Math.max(0, Math.floor(nowMs / 1000)) % 2 ** 32;
  const random = Array.from(randomBytes.slice(0, ENTRY_ID_RANDOM_BYTES), byte => byte.toString(16).padStart(2, '0'));
  return seconds.toString(16).padStart(8, '0') + random.join('');
}
