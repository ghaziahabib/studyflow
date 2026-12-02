"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { TZ_COOKIE, isValidTimeZone } from "@/lib/time";

/**
 * Detects the browser's IANA timezone and stores it in a cookie so server
 * components can render dates in the student's local time. Refreshes once if
 * the stored value was missing or out of date (e.g. the student travelled).
 */
export function TimezoneSync() {
  const router = useRouter();

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!isValidTimeZone(tz)) return;

    const current = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${TZ_COOKIE}=`))
      ?.split("=")[1];

    if (current && decodeURIComponent(current) === tz) return;

    document.cookie = `${TZ_COOKIE}=${encodeURIComponent(tz)}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [router]);

  return null;
}
