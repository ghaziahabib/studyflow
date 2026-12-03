# StudyFlow

An adaptive study planner for Cambridge O Level, AS and A Level students. Add your subjects,
assignments, deadlines and exams; StudyFlow builds a realistic timetable, leaves room for the
unexpected, and reschedules when you fall behind. **Plan → Study → Track → Adapt.**

> Work in progress. Steps 1-2 of 8 are done: accounts, onboarding, subjects, tasks, weekly
> availability and blocked time. Other sections show "Coming soon".

The timetable is produced by a deterministic, unit-tested scheduling engine, never by the AI. The AI
assistant only turns plain English into tasks (which you confirm) and explains the plan.

## Tech

Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · shadcn/ui · Supabase (Postgres + Auth) · zod ·
Vitest · deployed on Vercel.

## Run locally

1. Create a free project at [supabase.com](https://supabase.com).
2. `cp .env.example .env.local` and fill in the Supabase URL, anon key and service-role key
   (Project Settings → API).
3. In Supabase → Authentication → URL Configuration, set Site URL to `http://localhost:3000` and add
   `http://localhost:3000/auth/callback` to Redirect URLs.
4. In Supabase → SQL Editor, paste and run each file in `supabase/migrations/` in order: `0001_init.sql`
   (tables, row-level security, sign-up trigger), then `0002_plans.sql` (saving generated plans), then
   `0003_tracking.sql` (marking sessions done/missed and applying reschedules).
5. `npm install` then `npm run dev`, and open http://localhost:3000.

| Script              | What it does         |
| ------------------- | -------------------- |
| `npm run dev`       | Start the dev server |
| `npm run build`     | Production build     |
| `npm run lint`      | ESLint               |
| `npm run typecheck` | TypeScript check     |
| `npm test`          | Unit tests (Vitest)  |
