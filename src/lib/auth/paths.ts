/** Route rules shared by the proxy, auth actions and pages. Pure: unit-tested. */

export const APP_HOME = "/app";
export const AUTH_PAGES = ["/login", "/signup"] as const;

/** True for `/app` and anything below it (but not e.g. `/apple`). */
export function isProtectedPath(pathname: string): boolean {
  return pathname === APP_HOME || pathname.startsWith(`${APP_HOME}/`);
}

export function isAuthPage(pathname: string): boolean {
  return (AUTH_PAGES as readonly string[]).includes(pathname);
}

/**
 * Sanitises a post-login redirect target. Only same-origin paths inside the
 * app are allowed, which prevents open redirects like `?next=//evil.com`.
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== "string") return APP_HOME;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return APP_HOME;
  const pathname = next.split(/[?#]/)[0];
  return isProtectedPath(pathname) ? next : APP_HOME;
}
