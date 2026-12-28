# jourIn

A web journaling app. The user answers reflection questions, keeps a history of entries, and can turn entries into LinkedIn posts with AI (Groq). Live at https://jour-in.vercel.app/. Guiding goal: **make the user better than they were before they found the app.**

## Sources of truth (read before any work)
The founder's notes live outside the repo, in `/Users/mac/job_search/notes/1 Projects/my notes on jour-in journaling applications/`:
1. `in_progress_jourIn.md`: current To-Do, On-Hold and Waiting tasks.
2. `DONE.md`: shipped user stories. `plan_US*.md`: plans for single stories.
3. `Domain-Driven Design.md`, `System_Design.md`: the founder's design thinking for the planned DDD rebuild.
4. `reviews/`: Scrum Master, Architect and QA reports.

**The founder owns these notes.** Agents never edit them unless asked; propose changes in the PR description or in a review report instead. If the notes and the code conflict, stop and ask.

## Stack
Next.js (App Router) · React 19 · TypeScript · Tailwind 4 · Prisma + MongoDB · NextAuth v4 (credentials) · Groq SDK · Jest + Testing Library · pnpm.

## Layout
```
app/
  api/          # route handlers (journal, custom-titles, generate, coach, habits, export, upload, streak, auth, register, feedback)
  components/   # React UI; *DB.tsx files are the signed-in variants of guest components
  hooks/        # localStorage + reward hooks
  lib/          # prisma client, auth helpers, security, input validation, prompt templates
  utils/        # pure helpers (prompt text, weekly summary, debounce)
  auth/ coach/ habits/   # feature pages
prisma/schema.prisma     # MongoDB models
__tests__/               # Jest suites
```

## Storage rule (dual storage)
- **Guest:** everything is in `localStorage` (`jourin_*` keys).
- **Signed in:** data that is synced goes through `app/api/*` → Prisma. Today that covers entries, custom titles and additional fields (US016). Draft text and goals are still localStorage-only (known gap).
- Guest → account migration on login does **not** exist yet (Sprint 3).
- An entry is saved through `useJournal().submitEntry`; the draft is cleared only after the save succeeds.
- Read localStorage only after hydration (in `useEffect`) to avoid SSR mismatches. Use one stable debounce per save, not one per render.

## Rules for API routes
- Every user-owned query is scoped by the session user's **id** taken from the server session, never from the request body or by email.
- Validate request structure with zod and rate-limit AI and auth endpoints. Never filter user text by keywords: it is always rendered escaped. Known issue: the in-memory rate limiter in `app/lib/security.ts` shares one counter per IP and does not work across serverless instances (Sprint 2).
- Never return `error.message` or other internal details to the client.
- No secrets in client code. Never read, print or commit `.env*`.

## Known state (2026-12-04 review)
- Since Sprint 1 the baseline is green: `pnpm test`, `pnpm lint` and `pnpm exec tsc --noEmit` must stay green on every branch. Route handler tests use `/** @jest-environment node */` and real `Request` objects.
- `modules/reflection/` is the first DDD module: domain rules (`domain/entry.ts`), the `JournalRepository` port with local and HTTP adapters, the `submitEntry` use case and the `useJournal` hook. New journal logic goes there, not into components.
- **Ubiquitous language:** use the terms in `docs/domain/ubiquitous-language.md` in stories, code and UI. A new term is added there first.
- "Prompt" means two different things in the code: the reflection question the user answers, and the text sent to the LLM. In new code, say **Reflection Question** for the first and **Post Prompt** for the second.
- Full findings and the planned DDD migration path are in `reviews/` in the founder's notes.

## Commands (macOS / zsh)
```zsh
pnpm dev                 # http://localhost:3000
pnpm test                # Jest
pnpm lint                # eslint . (generated files are ignored)
pnpm exec tsc --noEmit
pnpm prisma generate     # also runs on postinstall
```
Do not run `prisma db push` or anything that touches the PROD database without the founder's explicit go-ahead. Use the DEV database for experiments.

## Workflow (TractionJournal method)
- Roles live in `.claude/agents/`. **Segregation of duties** — each role does only its own job:
  | Role | Does | Never |
  |---|---|---|
  | **scrum-master** | Writes stories (AC + Gherkin + points), sprint summary | Code, design |
  | **architect** | Design note per story: root cause, layer/module, files, technologies, risks | Code or tests |
  | **developer** | The only role that writes code and tests; fixes QA findings | Changes AC or design on its own; edits notes |
  | **qa-reviewer** | Tests and reviews; sends findings back with file:line | Fixes anything, even one line |
- **The main Claude session is the orchestrator**, not a team member: it runs the loop and relays between roles and the founder, and does not write product code itself. QA reviews a fixed commit in its own `git worktree`, never in the main working tree, so the Developer can keep working in parallel. Follow the founder gates below for every story.
- **Founder gates (2026-12-16). Stop at each gate and wait for the founder's answer. Silence, or an answer about something else, is not approval.**
  1. **Questions first.** The orchestrator asks the founder every open question and gets the answers before passing anything to the scrum-master.
  2. **Story review.** The scrum-master writes the story; the orchestrator saves it in `docs/stories/` and shows the founder which rules come from the founder's ideas and which the team added. No design, code or tests until the founder approves the story.
  3. **Build.** After approval: architect → developer → qa-reviewer → (CHANGES REQUESTED → developer fixes → qa-reviewer re-tests, repeat) → PASS. If a new question changes what the user sees or what the story promises, stop and ask the founder.
  4. **Final check.** The founder tries the finished work. Merge or push only when the founder says so.
- Write for the founder in short, plain words: one page at most, code-style outlines over long text.
- Each story has a user story, Acceptance Criteria and Gherkin scenarios. Every scenario becomes a Jest test whose name matches the scenario title.
- One story = one branch = one PR. Commit messages start with the story id: `US0xx: <what changed>`.
- Definition of Done: all ACs met, `pnpm lint && pnpm test && pnpm exec tsc --noEmit` green, QA review passed, and the founder approves. **Never merge.** The founder merges.
- Remove debug `console.log` before opening a PR.
- **New models:** when a newer Claude model is released, ask the founder whether to upgrade before switching the session or the agents in `.claude/agents/`. Agents use the `opus` alias, which always picks the newest Opus; pin a version only if the founder asks. (2026-12-21: upgraded to Opus 5.6.)

## Product principles
Simplicity first: a new user must understand what to do in the first 30 seconds. Defaults must work with zero setup. Never lose the user's writing.

## Founder decisions (2026-12-04)
- **DDD rebuild is happening now, incrementally.** Follow the Architect's migration path: `modules/<context>/{domain,application,ports,adapters}`, with thin route handlers and components. Code in `domain/` imports nothing from React, Next or Prisma. Build new features on the new model; don't patch the old JSON fields.
- **Content/Coach and Habits are on hold** (Habits added 2026-12-07). No new work on `/coach` or `/habits` (including their tests and specs). Generate Post builds the post from **only the entry just written**, never from history.
- **Time:** always use the user's local time zone (detected in the browser and stored on the user). Never use server time or UTC for "today", streaks, habit days or export filters.
- **Approved dependencies:** zod, a shared rate-limit store, an email provider for password reset. Record the exact choice in an ADR.
- **"Add question" button:** always visible, clearly labelled, placed right after the last question.
- **Guest → account merge on login: the server wins and guest data only adds.** Load from the server first. Import only guest-created entries (dedupe by `clientId`) and guest-created questions not already on the server (compare case- and space-insensitively), appended at the end. Never import default questions. Never overwrite, rename or delete server data. If the server load fails, don't import or save anything. Clear localStorage only after the server confirms.
