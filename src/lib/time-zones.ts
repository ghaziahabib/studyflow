import "server-only";

/**
 * IANA zones for the timezone picker. Computed on the server and passed to the
 * client so the server-rendered list and the hydrated list are identical.
 */
export function listTimeZones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes("UTC") ? zones : ["UTC", ...zones];
}
