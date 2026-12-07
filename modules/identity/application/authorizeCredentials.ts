import { normalizeEmail } from '../domain/email';

export type CredentialsUser = { password?: string | null };

export type CredentialsDeps<U extends CredentialsUser> = {
  findUserByEmail: (email: string) => Promise<U | null>;
  comparePassword: (plain: string, hash: string) => Promise<boolean>;
};

/**
 * Check email + password. Returns the user, or null for every failure
 * (missing input, unknown email, no password, wrong password, lookup error),
 * so the caller cannot tell which one happened. Never throws.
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
    const normalized = normalizeEmail(email);
    let user = await deps.findUserByEmail(normalized);

    // Accounts created before emails were lowercased may be stored in mixed case.
    const trimmed = email.trim();
    if (!user && trimmed !== normalized) {
      user = await deps.findUserByEmail(trimmed);
    }

    if (!user || !user.password) return null;
    return (await deps.comparePassword(password, user.password)) ? user : null;
  } catch (error) {
    console.error('Sign-in lookup failed', error);
    return null;
  }
}
