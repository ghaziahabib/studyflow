# How the StudyFlow scheduler works

StudyFlow's timetable is built by a small scheduling engine written in plain TypeScript
(`src/lib/scheduler/`). It doesn't use AI, a database or the clock. You give it a description of
the student's week and their tasks, and it gives back a list of study sessions. **Give it the same
input and it always produces the same timetable.** That makes it testable and explainable, and it
means a student can trust the plan.

The AI assistant (step 7) never builds the timetable. It only turns plain English into a task that
the student confirms, and explains plans using the numbers this engine produces.

## What goes in, what comes out

**Input**

- today's date (and optionally the current time, so it won't plan in the past)
- the student's limits: maximum study minutes per day, usual session length, break length,
  buffer percentage, rest days
- weekly availability slots (e.g. Mon–Fri 16:00–19:00)
- blocked time: weekly (football every Wednesday) or one-off (a wedding on 8 Dec)
- existing sessions: fixed, manual, completed and partly done sessions are respected
- tasks: subject, deadline, estimated minutes, minutes already done, difficulty, confidence,
  the student's own priority boost
- subjects: exam dates and, optionally, a past-paper average

**Output**

- proposed sessions, each with a short reason, e.g.
  `Exam Mon, 14 Dec (in 7 days) · hard (4/5) · low confidence (2/5) · past papers avg 52% · part 1 of 6`
- work that can't fit, with why (e.g. "12h 10m doesn't fit before the deadline on Thu, 10 Dec…")
- each task's priority score with its breakdown
- summary numbers: minutes free, minutes kept as buffer, minutes available, needed and scheduled

The planning window is 14 days by default. It stretches to the latest deadline, up to 60 days.

## The five steps

### 1. Find the real free time

For every day in the window:

```
free time = availability slots
          − blocked events (weekly and one-off)
          − sessions that must stay (fixed, manual, already studied), plus a break either side
          − the part of today that has already passed
```

Rest days have no free time. Gaps shorter than 20 minutes are dropped because they're too short to
study in.

Then two limits are applied:

```
budget = min( free time × (1 − buffer%),  max daily minutes − minutes already kept that day )
```

The **buffer** is deliberate empty time. With a 20% buffer, a fifth of every day's free time stays
open for the unexpected (a surprise assignment, a family function). This is why missed work can
usually be recovered without moving everything else.

### 2. Score every task

Each task gets a priority score: a plain sum of six parts. Every part is first scaled to the range 0
to 1 (past papers: −1 to 1), then multiplied by a weight. The weights live in one object in
`config.ts`, so each weight is simply "the most points this factor can add":

| Part | Weight | Formula | Idea |
|---|---|---|---|
| Urgency | 40 | `1 / (1 + daysLeft / 7)` | 0.5 at a week away, rising sharply in the last days |
| Workload | 25 | `min(1, minutes left / study minutes available before the due date)` | a big task in little time is urgent even if it's not due tomorrow |
| Difficulty | 10 | `(difficulty − 1) / 4` | hard work first, while there's time |
| Low confidence | 10 | `(5 − confidence) / 4`, unrated counts as 3 | topics the student feels shaky on |
| Past papers | 10 | below 60%: `(60 − avg) / 60`; above 85%: `−(avg − 85) / 15`; else 0 | weak results raise priority, strong ones lower it |
| Boost | 8 per step | the student's own −2…+2 | the student always has the final say |

The **due date** is the task's deadline, or the subject's exam if the exam comes first (revising
after the exam is pointless).

**Rule: no study on the due date itself.** Work must be finished on a day *before* the due date. An
essay due Friday is handed in on Friday, so Friday evening is too late, and on exam day you sit the
exam rather than revise for it. A task due in 3 days can therefore use today and the next two days.
A task due today has no study day left and is reported as "not enough time".

The full breakdown is returned, so the app can show *why* a task ranks where it does.

### 3. Split work into sessions

Each task's remaining minutes are cut into pieces of the student's session length, rounded to
5 minutes. No piece is ever shorter than 20 minutes. If the last piece would be too short, it takes
time from the one before:

```
100 min, 45-min sessions  →  45 + 45 + 10  →  45 + 35 + 20
```

Hard tasks get shorter sessions, because concentration drops on difficult material. Difficulty 4
uses 80% of the usual length and difficulty 5 uses two-thirds (45 → 35 and 30 minutes).

### 4. Place the sessions: deadline-aware greedy

Days are filled one at a time, from today. Each time a session is placed, the planner asks:
**which task should get the next slot?**

1. **Safety check first.** For each candidate, it checks whether placing one session today would
   make *any* deadline impossible to meet. It sorts all remaining work by due date (*earliest
   deadline first*). For each due date it compares:

   ```
   work due by D   vs   study minutes left before D
   ```

   The "overload" is the total amount by which work exceeds time. A session is *safe* if it doesn't
   increase that overload.
2. **Among safe candidates, the highest score wins.** If nothing is safe, the earliest deadline
   wins. That is the best possible damage limitation.
3. **Variety.** The planner first looks for a slot where the session before and after is a
   *different subject*. It only puts the same subject back to back if no other subject's session
   fits.
4. **Hard limits are never broken.** These are: availability, blocked time, breaks between
   sessions, the daily maximum, the buffer, at most two sessions of the same task per day, and
   nothing on or after the due date. Work that doesn't fit is reported, never squeezed in.

Why the safety check matters: suppose a task with a high score is due in 12 days, and a
lower-scoring task needs every free minute of the next two days. Pure "highest score first" would
miss the urgent deadline. The safety check notices this and lets the urgent task go first. There is
a test for exactly this case.

### 5. Be deterministic

All input lists are sorted into a fixed order first. Every tie is broken by id. The engine never
reads the clock or uses randomness. One test shuffles the input and checks that the output is
identical byte for byte.

## Worked example

**Today:** Monday 7 December. The student studies Mon–Fri 16:00–19:00 and Saturday 10:00–13:00, and
rests on Sundays. Football is every Wednesday 17:00–18:00. Their limits are a 120-minute daily
maximum, 45-minute sessions, 10-minute breaks and a 20% buffer.

| Task | Due | Minutes | Difficulty | Confidence | Past papers |
|---|---|---|---|---|---|
| Physics worksheet | deadline Thu 10 Dec | 90 | 3 | 3 | 78% |
| Maths revision | deadline Fri 18 Dec, **exam Mon 14 Dec** | 180 | 4 | 2 | 52% |
| Chemistry notes | deadline Fri 18 Dec | 120 | 2 | 4 | 90% |

**Step 1, free time.** Monday has 180 free minutes. Keeping 20% as buffer leaves 144, rounded down
to 140, and the 120-minute maximum lowers it to **120**. Wednesday loses an hour to football:
120 free → **95**. Before the Maths exam (Mon–Sat) there are 120+120+95+120+120+120 = **695**
study minutes. Across the 14-day window, 2,040 minutes are free, 450 stay as buffer and 1,390 can
be used. Only 390 are needed.

**Step 2, scores.**

| Task | Urgency | Workload | Difficulty | Low conf. | Past papers | Total |
|---|---|---|---|---|---|---|
| Physics (3 days) | 40 × 1/(1+3/7) = **28** | 25 × 90/335 = **6.7** | **5** | **5** | 0 | **44.7** |
| Maths (exam, 7 days) | 40 × 1/(1+7/7) = **20** | 25 × 180/695 = **6.5** | **7.5** | **7.5** | 10 × 8/60 = **1.3** | **42.8** |
| Chemistry (11 days) | **15.6** | 25 × 120/1150 = **2.6** | **2.5** | **2.5** | −10 × 5/15 = **−3.3** | **19.9** |

Maths almost catches Physics despite being due four days later. It is hard, the student isn't
confident, and their past papers are weak. Chemistry drops because the student already scores 90%.

**Step 3, splitting.** Physics: 45 + 45. Maths is difficulty 4, so it uses 35-minute sessions:
35 × 4 + 20 + 20. Chemistry: 45 + 45 + 30.

**Step 4, the timetable produced:**

| Day | Sessions |
|---|---|
| Mon 7 | 16:00 Physics 45 · 16:55 Maths 35 · 17:40 Maths 35 |
| Tue 8 | 16:00 Physics 45 · 16:55 Maths 35 · 17:40 Maths 35 |
| Wed 9 | 16:00 Maths 20 · 16:30 Maths 20 · *(football)* · 18:00 Chemistry 45 |
| Thu 10 | 16:00 Chemistry 45 · 16:55 Chemistry 30 |

Notice:

- Physics is finished by Tuesday, before Thursday's deadline.
- Maths is finished days before the exam.
- No day goes over 120 minutes, and Friday onwards is left free.
- On Monday, Maths runs back to back. That's because Chemistry's 45-minute session didn't fit in
  the 40 minutes left under the daily maximum. The variety rule gives way only when no alternative
  fits.

## When the student falls behind: `rescheduleMissed()`

A missed session adds nothing to "minutes completed", so its minutes automatically return to the
task. For a partly done session, only the unfinished part returns. The engine then finds new time
in two stages:

1. **Fill gaps, move nothing.** Every future session stays where it is. The unfinished work goes
   into free time, *at most one session of that task per day*, on the lightest days before the due
   date. This spreads it out instead of piling it onto tomorrow.
2. **Rebuild the flexible part** (only if stage 1 can't fit it all). Future automatic sessions that
   aren't fixed are re-planned with the normal planner, still one session per day for the affected
   task (two if a deadline requires it).

**A changed week counts too.** If a flexible future session now clashes with the week (a new
blocked event such as "family function Saturday 2–8pm", a new rest day, or changed study times),
`displacedSessions()` finds it and its work is re-placed exactly like missed work, reported as
*moved*. "I can't study today" is just a blocked event from now until midnight.

**Sessions nobody marked.** The app never marks a session missed by itself. A past session still
marked "planned" is assumed done (its minutes count towards the task, and if it was earlier today,
towards today's daily limit), and the preview says how many such sessions there are.

Fixed and manual sessions never move in either stage. The result is a **diff** (added / moved /
removed / unchanged) plus a paragraph built from the data, with no AI:

> You missed 1 session (Maths revision), leaving 35m unfinished. StudyFlow fitted it into free time
> on Fri, 11 Dec, without moving any of your other sessions.

That is the worked example on Tuesday, after Monday's 16:55 Maths session was missed. Friday was the
lightest day before the exam, since Tuesday, Wednesday and Thursday already had 75–115 minutes of
study.

## When work can't fit

The engine never breaks a limit to squeeze work in. It reports the minutes that don't fit as one of:

- **deadline passed:** the due date is already behind us
- **not enough time:** there's no room before the due date within free time, the daily maximum and
  the buffer, or the task is due today
- **beyond the window:** the due date is more than 60 days away, so it will be planned nearer the
  time

## Talking points (and honest limitations)

- **Why not let an AI build the timetable?** An AI can produce a different plan every run, can't
  guarantee limits are respected, and can't be unit-tested. Scheduling is a constraint problem, so
  plain code is the right tool. The AI is used where it is strong: understanding language.
- **Greedy, not optimal.** Finding the perfect timetable is a hard combinatorial problem. A greedy
  pass with an earliest-deadline-first safety check is fast, predictable and easy to explain. The
  catch is that it can occasionally miss a cleverer packing, for example fitting a 45-minute session
  into a 40-minute gap by shortening it.
- **Capacity check, not exact fit.** The safety check counts minutes, not exact slot shapes. It can
  call a day "safe" when the minutes exist but are fragmented. That rarely matters because of the
  buffer and the 5-minute grid, and the final report is always exact.
- **Tunable.** Every weight and threshold is in `config.ts`, in one place, with comments.
- **Cost.** For d days, n tasks and s sessions, the work is roughly s × n × n (each placement runs
  the capacity check for each candidate). That's instant for a student's workload: up to 60 days and
  a few dozen tasks.

## Where to look

| File | What it does |
|---|---|
| `types.ts` | input and output shapes |
| `config.ts` | every weight and tunable number |
| `free-time.ts` | step 1 |
| `priority.ts` | step 2 |
| `split.ts` | step 3 |
| `plan.ts` | steps 4–5, `generatePlan()` |
| `reschedule.ts` | `rescheduleMissed()`, `displacedSessions()` and the explanation |
| `explain.ts` | the human-readable reasons |
| `scheduler.test.ts` | the tests: availability and blocked time, limits and buffer, deadlines, splitting, variety, fixed sessions, spreading missed work, impossible workloads, determinism |
