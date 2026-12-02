/**
 * Every tunable number in the scheduler lives here, so the behaviour is
 * transparent and can be changed in one place. docs/scheduler.md explains each.
 */

/**
 * Priority score weights. Each factor is first normalised to 0..1 (or -1..1),
 * then multiplied by its weight, so a weight is "the most points this factor
 * can contribute". The total is a plain sum.
 */
export const PRIORITY_WEIGHTS = {
  /** Closeness of the due date. */
  urgency: 40,
  /** Remaining work as a share of the free study time left before the due date. */
  workload: 25,
  /** Harder tasks first, while energy and time allow. */
  difficulty: 10,
  /** Low self-rated confidence needs more attention. */
  lowConfidence: 10,
  /** Weak past-paper results raise priority; strong ones lower it. */
  pastPapers: 10,
  /** Points per step of the student's own priority_boost (-2..+2). */
  boostPerStep: 8,
} as const;

export const PRIORITY_TUNING = {
  /**
   * Urgency = 1 / (1 + daysLeft / halfLifeDays). At halfLifeDays days left the
   * urgency is 0.5; it climbs steeply in the last few days.
   */
  urgencyHalfLifeDays: 7,
  /** Past-paper average (%) below which priority rises... */
  pastPaperWeakBelow: 60,
  /** ...and above which it falls. In between: no effect. */
  pastPaperStrongAbove: 85,
  /** Confidence assumed when the student didn't rate it (1-5 scale, 3 = neutral). */
  unknownConfidence: 3,
} as const;

export const PLANNING = {
  defaultHorizonDays: 14,
  maxHorizonDays: 60,
  /** No session is shorter than this. */
  minSessionMinutes: 20,
  /** Sessions start and end on this grid. */
  slotGranularityMinutes: 5,
  /** At most this many sessions of the same task on one day. */
  maxSessionsPerTaskPerDay: 2,
  /** When rescheduling missed work, try this cap first so the work spreads out. */
  spreadSessionsPerTaskPerDay: 1,
  /**
   * Shorter sessions for hard tasks: session length is multiplied by this
   * factor for the given difficulty (then rounded to the grid, >= minimum).
   */
  hardTaskSessionFactor: { 4: 0.8, 5: 2 / 3 } as Record<number, number>,
} as const;
