// Reflection domain: when is an imported entry "already there"? No React, Next or Prisma.

/** "\r\n" and a lone "\r" become "\n". A "\r" in a stored answer is an artifact of the old uploader, not writing. */
export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/**
 * Founder decision: an entry is already there when it has the same moment (to the second)
 * and the same answers. Blank answers don't count; order doesn't matter.
 */
export function entryFingerprint(atMs: number, answers: readonly { key: string; answer: string }[]): string {
  const normalized = answers
    .filter(a => a.answer.trim() !== '')
    .map(a => [a.key, normalizeLineEndings(a.answer)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `${Math.floor(atMs / 1000)}\u0000${JSON.stringify(normalized)}`;
}
