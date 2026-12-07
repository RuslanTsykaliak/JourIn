// Reflection domain: when is an imported entry "already there"? No React, Next or Prisma.

/**
 * Founder decision: an entry is already there when it has the same moment (to the second)
 * and the same answers. Blank answers don't count; order doesn't matter.
 */
export function entryFingerprint(atMs: number, answers: readonly { key: string; answer: string }[]): string {
  const normalized = answers
    .filter(a => a.answer.trim() !== '')
    .map(a => [a.key, a.answer] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `${Math.floor(atMs / 1000)}\u0000${JSON.stringify(normalized)}`;
}
