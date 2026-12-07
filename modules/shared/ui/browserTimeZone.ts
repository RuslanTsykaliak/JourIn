/** The browser's IANA time zone, sent with Download and Upload so days and times are the user's own. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
