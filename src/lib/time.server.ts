import "server-only";
import { cookies } from "next/headers";
import { getProfile } from "@/lib/db/queries";
import { TZ_COOKIE, isValidTimeZone, normaliseTimeZone } from "@/lib/time";

/** The zone detected in this browser (sf_tz cookie, set by <TimezoneSync />), if any. */
export async function getBrowserTimeZone(): Promise<string | null> {
  const value = (await cookies()).get(TZ_COOKIE)?.value;
  return isValidTimeZone(value) ? value : null;
}

/**
 * The student's timezone for server rendering: the one saved on their profile,
 * else the browser-detected one, else UTC. Must render inside <Suspense>.
 */
export async function getTimeZone(): Promise<string> {
  const [profile, browser] = await Promise.all([getProfile().catch(() => null), getBrowserTimeZone()]);
  return normaliseTimeZone(profile?.timezone ?? browser);
}
