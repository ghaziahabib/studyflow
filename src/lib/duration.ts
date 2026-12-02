/** Duration helpers (minutes). Pure, unit-tested. */

export function splitMinutes(total: number): { hours: number; minutes: number } {
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** 95 -> "1h 35m", 120 -> "2h", 45 -> "45m", 0 -> "0m" */
export function formatMinutes(total: number): string {
  const { hours, minutes } = splitMinutes(Math.max(0, Math.round(total)));
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}
