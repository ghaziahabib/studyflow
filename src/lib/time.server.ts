import "server-only";
import { cookies } from "next/headers";
import { TZ_COOKIE, normaliseTimeZone } from "@/lib/time";

/**
 * The student's timezone for server rendering. For now this comes from the
 * `sf_tz` cookie set by <TimezoneSync />; from step 2 the profile row is the
 * source of truth and this becomes the fallback. Must render inside <Suspense>.
 */
export async function getTimeZone(): Promise<string> {
  const store = await cookies();
  return normaliseTimeZone(store.get(TZ_COOKIE)?.value);
}
