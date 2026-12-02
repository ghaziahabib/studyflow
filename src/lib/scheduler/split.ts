/**
 * Step 3: split a task's remaining minutes into sessions.
 *
 *   session length = session_minutes, shortened for hard tasks
 *                    (x0.8 at difficulty 4, x2/3 at difficulty 5), on a 5-minute grid
 *   sessions       = as many full-length sessions as fit, then one shorter one
 *   the last one is never under 20 minutes: if it would be, minutes are moved
 *   to it from the previous session ("45, 45, 10" becomes "45, 35, 20"), or,
 *   if that would make the previous one too short, the two are merged
 *   anything under 20 minutes in total becomes one 20-minute session
 */
import { PLANNING } from "./config";
import { ceilTo, floorTo } from "./intervals";

export function sessionLengthFor(sessionMinutes: number, difficulty: number): number {
  const factor = PLANNING.hardTaskSessionFactor[difficulty] ?? 1;
  const length = floorTo(sessionMinutes * factor, PLANNING.slotGranularityMinutes);
  return Math.max(PLANNING.minSessionMinutes, length);
}

export function splitIntoSessions(minutes: number, sessionMinutes: number, difficulty: number): number[] {
  if (minutes <= 0) return [];
  const min = PLANNING.minSessionMinutes;
  const total = Math.max(min, ceilTo(minutes, PLANNING.slotGranularityMinutes));
  const size = sessionLengthFor(sessionMinutes, difficulty);

  const chunks: number[] = [];
  let left = total;
  while (left > size) {
    chunks.push(size);
    left -= size;
  }
  chunks.push(left);

  const last = chunks.length - 1;
  if (last > 0 && chunks[last] < min) {
    const shortfall = min - chunks[last];
    if (chunks[last - 1] - shortfall >= min) {
      chunks[last - 1] -= shortfall; // rebalance: "45, 45, 10" -> "45, 35, 20"
      chunks[last] = min;
    } else {
      chunks[last - 1] += chunks.pop()!; // sessions this short can't donate: merge instead
    }
  }
  return chunks;
}
