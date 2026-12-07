/** The one place an email is normalized: registration, duplicate checks and sign-in all use this. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}
