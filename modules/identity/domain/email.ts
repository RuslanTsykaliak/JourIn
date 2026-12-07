/** The one place an email is normalized: registration, duplicate checks and sign-in all use this. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** True when both are the same address once normalized. A missing stored email never matches. */
export function sameEmail(stored: string | null | undefined, typed: string): boolean {
  if (typeof stored !== 'string') return false;
  return normalizeEmail(stored) === normalizeEmail(typed);
}
