# ADR-010: Browser videos — Playwright
Status: Accepted (2026-12-26). Approved by the founder; story US061.

## Context
The founder wants to see how jourIn's main features work, and that they work, in four short videos. Jest runs in a pretend browser (jsdom): it has no layout and can't record anything.

## Decision
- `@playwright/test` **1.66.1** (exact pin), a dev dependency. It has no install script, so `pnpm-workspace.yaml` `allowBuilds` is unchanged. Nothing of it goes into the app.
- `pnpm videos` runs the scripts in `browser-tests/` and writes `videos/index.html` with one video per script.
- It uses the Chrome installed on the computer (`channel: 'chrome'`), without a window. Only Playwright's own small ffmpeg is needed for recording: `pnpm exec playwright install ffmpeg`.
- **No jourIn server runs.** The page is copied without `app/api`, `app/auth`, `app/coach`, `app/habits`, the database client and any `.env*` file, and built as plain files. Playwright hands those files to Chrome. No port is used.
- Every request gets a file, a pretend answer, or is stopped. A stopped request fails the run, and Chrome itself can't look up any address.
- `videos/` stays out of git through its own `videos/.gitignore`, written by each run.

## Consequences
- The videos show the page, not the real sign-in, database, AI, LinkedIn or live website.
- A changed button or question text breaks a script. That is intended: the video would be out of date.
- The page code must not import from a left-out folder, or the copy doesn't build.
- The build fetches the Google fonts, so a run needs the internet.
- Chrome updates itself, so a new version may need a newer Playwright (and its ffmpeg).

## Alternatives
- **Run the real app with a test database:** one wrong setting could reach real data.
- **Playwright's own report:** each video is on its own page, below a long list of steps.
- **Recording the screen by hand:** proves nothing, and is out of date after the next change.
