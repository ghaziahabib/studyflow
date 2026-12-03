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
    (auth)/                   login, signup pages + actions.ts (login/signup/logout)
    auth/callback/route.ts    email-confirmation link handler (code or token_hash)
    app/(shell)/              /app pages inside the sidebar shell (AppGate -> onboarding redirect)
    app/onboarding/           first-run 3-step wizard (own layout, skippable)
  components/
    ui/                       shadcn components (generated; edit sparingly)
    forms/                    useActionForm/useAction (toasts), Field, pill radios, DurationInput
    app-shell/ auth/ subjects/ tasks/ settings/ onboarding/   feature components
    plan/ timetable/          generate+preview, reschedule banner/dialog, week/day/history views
    tracking/                 Done/Partly/Missed quick actions (+ follow-up), "Did you do these?" tray
  lib/
    db/types.ts               hand-written Database types (mirror the migrations!)
    db/queries.ts             server-only reads (session client, React cache)
    actions/                  "use server" mutations + server.ts helpers + result.ts
    validation/schemas.ts     zod schemas for every form (tested)
    dates.ts clock.ts duration.ts task-list.ts labels.ts   pure helpers (tested)
    supabase/                 client.ts, server.ts, admin.ts (service role, server-only), proxy.ts
    env.ts / env.server.ts / time.ts / time.server.ts / auth/paths.ts
    scheduler/                pure engine: generatePlan, rescheduleMissed; weights in config.ts
    plan/                     DB rows <-> engine (engine-input), preview + reschedule-view models,
                              timetable helpers (tested)
supabase/migrations/          SQL, pasted into the Supabase SQL Editor by hand, in order (idempotent)
docs/scheduler.md             how the engine works (algorithm, formula, worked example)
scripts/vitest.mjs            Vitest launcher (fixes Windows lower-case drive-letter bug)
```

## Conventions

- **Security:** secrets only on the server. Only `NEXT_PUBLIC_*` reaches the browser. The service-role
  client lives in `server-only` modules and is used only for trusted jobs (demo seeding). Every table has
  RLS scoped to `auth.uid()`. Use `getUser()` (verified), not `getSession()`, for auth decisions.
- **Mutations:** Server Actions in `lib/actions/`, session client only, zod-parse FormData, return
  `ActionResult`; `ok: true` only after a confirmed write. Update/delete must `.select("id")` and require
  one row (RLS makes other users' rows a silent no-op). Then `revalidateApp()`. UI toasts via `useActionForm`.
- **Plans:** preview first (no write), then `save_plan()` RPC: one transaction, idempotent per `plan_batch_id`,
  replaces only future flexible auto sessions (= `isFlexibleFutureSession`). Manual/fixed/done/past never move.
- **Tracking:** `mark_session()` RPC keeps `tasks.minutes_completed` in step (adds only the difference, so
  re-mark/undo never double counts). Never auto-mark missed: unmarked past sessions are *assumed done* in
  `toPlanInput`. Reschedules go through `apply_reschedule()` (same lock/batch rules as `save_plan`);
  handled missed/partial rows get `replanned = true`, which clears the "plan needs adjusting" banner.
- **Schema:** child rows use composite FKs `(parent_id, user_id)` so they can't point at another user's
  rows. Weekdays are 0-6, 0 = Sunday (display Monday-first). `date` = calendar day, `time` = local wall
  clock, `'24:00'` = end of day. New migration = new numbered file + update `lib/db/types.ts`.
- **Auth gating:** proxy redirects signed-out users from `/app/*` to `/login?next=…`; `AppGate`/`RequireUser`
  re-check in layouts. Redirect targets go through `safeNextPath`.
- **Time:** store UTC (`timestamptz`); render in the student's IANA timezone (browser-detected →
  `profiles.timezone`, falling back to the `sf_tz` cookie; `getTimeZone()`). Always pass `timeZone` to
  `Intl`. Client-rendered text must not depend on ICU/locale (hydration): use `formatCalendarDate`.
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
2. [x] Schema + data entry (profiles, subjects, tasks, availability, blocked time, onboarding, RLS)
3. [x] Scheduler engine (pure TS: urgency priority, session splitting, buffer, availability; tests)
4. [x] Plan UI + timetable (generate, view week/day, local-time rendering)
5. [x] Tracking + adaptive rescheduling (done/missed/partial, reschedule remaining work)
6. [ ] Past papers + dashboard (attempts, scores, Recharts progress)
7. [ ] AI assistant (NL → structured task with confirm step; explain-the-plan with our data)
8. [ ] Demo account + polish + deploy (seed via service role, Vercel env, README)
