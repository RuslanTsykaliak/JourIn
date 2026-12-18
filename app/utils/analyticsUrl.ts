// US052: Vercel's script reports location.href. Drop the query string and hash so
// nothing like a future password-reset token (/auth?token=...) ever leaves the browser.
// Removes data only; adds nothing to the event.
export function stripUrlQueryAndHash<T extends { url: string }>(event: T): T {
  return { ...event, url: event.url.split(/[?#]/)[0] };
}
