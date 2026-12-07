/**
 * True when `err` is Prisma's unique-constraint error (P2002) on `field`.
 * MongoDB reports the index name ("User_email_key"); SQL providers report an array (["email"]).
 */
export function isUniqueViolation(err: unknown, field: 'email' | 'username'): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { code, meta } = err as { code?: unknown; meta?: { target?: unknown } };
  if (code !== 'P2002') return false;
  return String(meta?.target ?? '').includes(field);
}
