"use client";

import { useSyncExternalStore } from "react";
import { isValidTimeZone } from "@/lib/time";

const subscribe = () => () => {};

function getSnapshot(): string | null {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isValidTimeZone(tz) ? tz : null;
}

/** The browser's IANA timezone; null during server rendering and hydration. */
export function useDetectedTimeZone(): string | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
