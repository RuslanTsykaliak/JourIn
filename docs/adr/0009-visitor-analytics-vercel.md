# ADR-009: Visitor analytics — Vercel Web Analytics
Status: Accepted (2026-12-18). Tool chosen by the founder ("please install web analytics"); story US052.

## Context
Nobody knows who visits jourIn. The database only shows registered users, and guests use the whole app without an account (their data stays in `localStorage`), so real use is invisible. The app is hosted on Vercel, and Web Analytics is already enabled for the project in the Vercel dashboard.

## Decision
- Vercel Web Analytics, package `@vercel/analytics` **2.0.1** (exact pin). Peers: `next >= 13`, `react ^18 || ^19`, so it works with Next 16.2.6 and React 19.1.0. No install scripts, so `pnpm-workspace.yaml` `allowBuilds` is unchanged.
- One `<VisitorAnalytics />` (`app/components/VisitorAnalytics.tsx`, a client component) inside `<body>` in `app/layout.tsx`. It renders `<Analytics beforeSend={stripUrlQueryAndHash} />` from `@vercel/analytics/next` and counts every page, including client-side route changes.
- Page visits only: no custom events, no user id. The only prop is `beforeSend`, and it only removes data: `stripUrlQueryAndHash` (`app/utils/analyticsUrl.ts`) cuts the query string and hash off the URL and adds nothing.
- Why strip: Vercel's script reports `location.href`, query string included. The planned password reset (ADR-008) uses links like `/auth?token=...`; stripping now keeps that token, and any future query data, out of analytics.

## What is collected / what is not
| Collected (by Vercel) | Not collected |
|---|---|
| Sent by the browser: the page URL without query string and hash (e.g. `https://jour-in.vercel.app/auth`) and the route | Query string and hash (e.g. a reset `?token=`) |
| Sent by the browser: the referrer when the visitor comes from another site | Entry text, questions, posts, goals |
| Derived by Vercel from the request: country, browser, OS, device type | Name, email, user id, session |
| Derived by Vercel: an anonymous daily visitor hash (resets every day) | Cookies (none are set); custom events (later story) |

No API key, no env variable, no consent banner needed (no cookies).

## Local dev and tests
- `NODE_ENV=development` or `test` → the package loads only the debug script (`script.debug.js`), which logs to the browser console and sends nothing.
- Production on Vercel → `/_vercel/insights/script.js`, served by Vercel for this project.
- Jest: `jest.config.js` maps `@vercel/analytics/next` to the package's CommonJS build (jsdom would otherwise pick the ESM build). The real component runs in tests in development mode; `__tests__/visitorAnalytics.test.tsx` checks that only the debug script is added, that the stripping `beforeSend` is the only prop and is registered, and that `?token=abc` is removed while a plain path is unchanged.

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
