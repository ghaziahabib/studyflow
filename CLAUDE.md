# StudyFlow

Adaptive AI study planner for Cambridge O/AS/A-Level students. A student's passion project for CS
university applications: it must be genuinely functional, clean and deployable on Vercel, but it is a
one-day MVP. **Favour working end-to-end features over breadth.**

Students enter subjects, assignments, deadlines, upcoming exams, and each task's estimated time and
difficulty. The app prioritises by urgency, splits big tasks into sessions, and builds a flexible
timetable with buffer for the unexpected (surprise assignment, family function). When the student falls
behind or misses sessions, it reassesses and reschedules. An AI assistant explains the plan and turns
plain English into tasks. Core loop: **PLAN → STUDY → TRACK → ADAPT**.

@AGENTS.md

## Architecture rule (non-negotiable)

- The timetable comes from a **deterministic, unit-tested TypeScript scheduling engine**
  (`src/lib/scheduler/`), never from the LLM. Same inputs → same plan.
- The LLM only (a) turns plain English into structured data (zod-validated) that the **user confirms
  before saving**, and (b) explains decisions using data we pass it. It never invents plan data.
- LLM: any OpenAI-compatible API via `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` (default Groq).
  Called from server code only.

## Stack

Next.js 16 (App Router, Turbopack, **Cache Components + Partial Prefetching on**) · React 19 ·
TypeScript strict · Tailwind v4 · shadcn/ui (radix-nova, `cn` package) · Supabase (Postgres + Auth via
`@supabase/ssr`) · zod 4 · Recharts (from step 6) · Vitest 4 · one project on Vercel.

## Next.js 16 gotchas (read `node_modules/next/dist/docs/` when unsure)

- Request interception lives in `src/proxy.ts` (export `proxy`); `middleware.ts` is deprecated.
- With Cache Components, anything reading `cookies()`, `headers()`, `searchParams` or the Supabase
  session must render **inside `<Suspense>`** (or the build fails). Keep page shells static; push
  session reads into small async leaf components. Client `useSearchParams()` also needs `<Suspense>`.
- Partial Prefetching can resolve `cookies()` during a runtime prerender, so `Date.now()`/`new Date()`/
  `Math.random()` after it still errors ("Blocking Route"). `await io()` (from `next/cache`) before such
  reads. The server Supabase `createClient()` already does this (auth checks token expiry with `Date.now()`).
- `LayoutProps<"/app">` / `PageProps<"/x">` are global generated types (`next typegen`).

## Folder structure

```
src/
  proxy.ts                    session refresh + /app protection (calls lib/supabase/proxy.ts)
  app/
    page.tsx                  public landing
    (auth)/login, signup      auth pages; (auth)/actions.ts = login/signup/logout server actions
    auth/callback/route.ts    email-confirmation link handler (code or token_hash)
    app/                      authenticated area at /app (layout = sidebar + mobile Sheet)
      tasks, timetable, past-papers, assistant, settings
  components/
    ui/                       shadcn components (generated; edit sparingly)
    app-shell/                nav, sidebar, user menu, RequireUser, ComingSoon, PageHeader
    auth/                     auth form
  lib/
    env.ts / env.server.ts    zod-validated env (public / server-only)
    supabase/                 client.ts (browser), server.ts (RSC/actions), admin.ts (service role,
                              server-only), proxy.ts (updateSession)
    auth/paths.ts             protected-route + safe redirect rules
    time.ts / time.server.ts  timezone helpers
    scheduler/                (step 3) pure scheduling engine + tests
supabase/migrations/          (step 2) SQL migrations, RLS policies
scripts/vitest.mjs            Vitest launcher (fixes Windows lower-case drive-letter bug)
```

## Conventions

- **Security:** secrets only on the server. Only `NEXT_PUBLIC_*` reaches the browser. The service-role
  client lives in `server-only` modules and is used only for trusted jobs (demo seeding). Every table has
  RLS scoped to `auth.uid()`. Use `getUser()` (verified), not `getSession()`, for auth decisions.
- **Mutations:** Server Actions with zod validation at every boundary; return `{ error }` for forms
  (`useActionState`); then `revalidatePath`/`redirect`.
- **Auth gating:** proxy redirects signed-out users from `/app/*` to `/login?next=…`; `RequireUser` in
  the /app layout is defence in depth. Redirect targets go through `safeNextPath`.
- **Time:** store UTC (`timestamptz`); render in the student's IANA timezone (browser-detected →
  `sf_tz` cookie now, profile column from step 2). Always pass `timeZone` to `Intl`; never call
  `toLocaleString()` without one. Use `src/lib/time.ts` helpers. 24-hour clock.
- **Engine code is pure:** no I/O, no `Date.now()` inside; pass "now" and the timezone in. Unit-test it.
- **Tests:** Vitest, `*.test.ts` next to the code. Pure logic (scheduler, parsing, paths, time) must be tested.
- **UI:** light, clean SaaS look; one accent colour (indigo, `--primary`); rounded-2xl cards, generous
  spacing; Geist font; shadcn components + lucide icons; mobile-first, sidebar from `md`.
- **Honesty:** unbuilt sections say "Coming soon" (`ComingSoon`). No fake data outside the demo account.
- Small, readable files; no premature abstraction; comments explain *why*.

## Commands

```
npm run dev         # http://localhost:3000
npm run build       # production build (works without real keys)
npm run lint
npm run typecheck   # next typegen && tsc --noEmit
npm test            # Vitest (via scripts/vitest.mjs)
```

Env: copy `.env.example` → `.env.local` (git-ignored). Supabase Auth redirect URL must include
`<site>/auth/callback`.

## Build order

1. [x] Scaffold + auth (Supabase email/password, proxy, app shell, placeholders, timezone detection)
2. [ ] Schema + data entry (profiles with timezone, subjects, tasks/exams, RLS, forms)
3. [ ] Scheduler engine (pure TS: urgency priority, session splitting, buffer, availability; tests)
4. [ ] Plan UI + timetable (generate, view week/day, local-time rendering)
5. [ ] Tracking + adaptive rescheduling (done/missed/partial, reschedule remaining work)
6. [ ] Past papers + dashboard (attempts, scores, Recharts progress)
7. [ ] AI assistant (NL → structured task with confirm step; explain-the-plan with our data)
8. [ ] Demo account + polish + deploy (seed via service role, Vercel env, README)
