import prisma from '@/app/lib/prisma';
import type { UserLookup } from '../ports/UserLookup';

export const MAX_EMAIL_CANDIDATES = 5;

export type LookedUpUser = {
  id: string;
  name: string | null;
  email: string | null;
  password: string | null;
  username: string | null;
  image: string | null;
};

/** Escape every regex metacharacter so the text is matched literally. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

type RawUser = {
  _id?: { $oid?: string } | string;
  name?: unknown;
  email?: unknown;
  password?: unknown;
  username?: unknown;
  image?: unknown;
};

const stringOrNull = (value: unknown) => (typeof value === 'string' ? value : null);

function toUser(raw: RawUser): LookedUpUser {
  const id = typeof raw._id === 'string' ? raw._id : raw._id?.$oid ?? '';
  return {
    id,
    name: stringOrNull(raw.name),
    email: stringOrNull(raw.email),
    password: stringOrNull(raw.password),
    username: stringOrNull(raw.username),
    image: stringOrNull(raw.image),
  };
}

/**
 * MongoDB equality is case-sensitive, so legacy mixed-case emails need a regex.
 * We build our own anchored, escaped pattern rather than rely on Prisma's `mode: 'insensitive'`.
 */
export const prismaUserLookup: UserLookup<LookedUpUser> = {
  async findUsersByEmailIgnoringCase(normalizedEmail) {
    const raw = await prisma.user.findRaw({
      filter: { email: { $regex: `^${escapeRegExp(normalizedEmail)}$`, $options: 'i' } },
      options: { sort: { joinedAt: 1 }, limit: MAX_EMAIL_CANDIDATES },
    });
    return (Array.isArray(raw) ? (raw as RawUser[]) : []).map(toUser);
  },
};
