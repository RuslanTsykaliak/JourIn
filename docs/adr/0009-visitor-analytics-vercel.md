# ADR-009: Visitor analytics — Vercel Web Analytics
Status: Accepted (2026-12-18). Tool chosen by the founder ("please install web analytics"); story US052.

## Context
Nobody knows who visits jourIn. The database only shows registered users, and guests use the whole app without an account (their data stays in `localStorage`), so real use is invisible. The app is hosted on Vercel, and Web Analytics is already enabled for the project in the Vercel dashboard.

## Decision
- Vercel Web Analytics, package `@vercel/analytics` **2.0.1** (exact pin). Peers: `next >= 13`, `react ^18 || ^19`, so it works with Next 16.2.6 and React 19.1.0. No install scripts, so `pnpm-workspace.yaml` `allowBuilds` is unchanged.
- One `<Analytics />` from `@vercel/analytics/next`, inside `<body>` in `app/layout.tsx`. It counts every page, including client-side route changes.
- Page visits only: no props, no `beforeSend`, no custom events, no user id.

## What is collected / what is not
| Collected (by Vercel) | Not collected |
|---|---|
| Page path and route (e.g. `/`, `/auth`) | Entry text, questions, posts, goals |
| Referrer (which site sent the visitor) | Name, email, user id, session |
| Country, browser, OS, device type | Cookies (none are set) |
| An anonymous daily visitor hash (resets every day) | Custom events (later story) |

No API key, no env variable, no consent banner needed (no cookies).

## Local dev and tests
- `NODE_ENV=development` or `test` → the package loads only the debug script (`script.debug.js`), which logs to the browser console and sends nothing.
- Production on Vercel → `/_vercel/insights/script.js`, served by Vercel for this project.
- Jest: `jest.config.js` maps `@vercel/analytics/next` to the package's CommonJS build (jsdom would otherwise pick the ESM build). The real component runs in tests in development mode; `__tests__/visitorAnalytics.test.tsx` checks that only the debug script is added.

## Cost
Free (Hobby) plan: a monthly event quota (about 50,000 events at the time of writing; check the Vercel dashboard). Page views count as events. If the quota is reached, collection pauses; the app keeps working.

## Founder setup
1. Already done: Vercel → project → Analytics → Enable.
2. After merge and deploy, open the site once and check the Analytics tab shows the visit (ad blockers may hide your own visits).

## Alternatives
- **PostHog** (later): custom events, funnels, A/B tests for the premium button. Needs an account, an API key and a cookie notice; too much for page counts now.
- **Plausible**: cookieless and privacy-friendly, but paid (no free hosted plan) and one more account.
- **Google Analytics**: cookies and a consent banner; against the simplicity principle.
- **Nothing**: we stay blind to guest use.
