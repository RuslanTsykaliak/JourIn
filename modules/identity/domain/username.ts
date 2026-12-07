import { normalizeEmail } from './email';

const FALLBACK_USERNAME = 'user';

/** Username candidate from the email's local part, limited to [a-z0-9._-]. */
export function usernameBase(email: string): string {
  const localPart = normalizeEmail(email).split('@')[0] ?? '';
  const cleaned = localPart.replace(/[^a-z0-9._-]/g, '');
  return cleaned || FALLBACK_USERNAME;
}

/** A retry candidate when the base username is already taken. */
export function usernameWithSuffix(base: string, suffix: string): string {
  return `${base}-${suffix}`;
}
