import { normalizeEmail, sameEmail } from '../domain/email';
import type { UserLookup } from '../ports/UserLookup';

export type CredentialsUser = { email?: string | null; password?: string | null };

export type CredentialsDeps<U extends CredentialsUser> = UserLookup<U> & {
  comparePassword: (plain: string, hash: string) => Promise<boolean>;
};

/**
 * Check email + password. Returns the user, or null for every failure
 * (missing input, unknown email, no password, wrong password, lookup error),
 * so the caller cannot tell which one happened. Never throws.
 *
 * Legacy accounts may differ only in case ("Foo@x.com" and "foo@x.com"). Candidates are tried
 * in this order: stored exactly as typed, stored normalized, then the rest oldest first;
 * the first whose password matches wins.
 */
export async function authorizeCredentials<U extends CredentialsUser>(
  credentials: { email?: unknown; password?: unknown } | undefined,
  deps: CredentialsDeps<U>
): Promise<U | null> {
  const email = credentials?.email;
  const password = credentials?.password;
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return null;
  }

  try {
    const typed = email.trim();
    const normalized = normalizeEmail(email);
    const found = await deps.findUsersByEmailIgnoringCase(normalized);

    const rank = (user: U) => (user.email === typed ? 0 : user.email === normalized ? 1 : 2);
    const candidates = found
      .filter(user => sameEmail(user.email, normalized) && !!user.password)
      .map((user, index) => ({ user, index }))
      .sort((a, b) => rank(a.user) - rank(b.user) || a.index - b.index)
      .map(({ user }) => user);

    for (const user of candidates) {
      if (await deps.comparePassword(password, user.password as string)) return user;
    }
    return null;
  } catch (error) {
    console.error('Sign-in lookup failed', error);
    return null;
  }
}
