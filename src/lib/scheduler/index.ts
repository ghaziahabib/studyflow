/**
 * StudyFlow scheduling engine. Pure TypeScript: no database, framework, clock
 * or randomness, so the same input always gives the same plan.
 * See docs/scheduler.md for how it works.
 */
export { generatePlan } from "./plan";
export { rescheduleMissed, isFlexibleFutureSession, displacedSessions, clashReason } from "./reschedule";
export type { DisplacedSession } from "./reschedule";
export { effectiveDueDate, scoreTask, urgencyFactor, pastPaperFactor } from "./priority";
export { splitIntoSessions, sessionLengthFor } from "./split";
export { isKeptSession } from "./free-time";
export { PRIORITY_WEIGHTS, PRIORITY_TUNING, PLANNING } from "./config";
export type * from "./types";
