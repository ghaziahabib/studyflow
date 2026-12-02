import { describe, expect, it } from "vitest";
import { isAuthPage, isProtectedPath, safeNextPath } from "./paths";

describe("isProtectedPath", () => {
  it("protects /app and its children", () => {
    expect(isProtectedPath("/app")).toBe(true);
    expect(isProtectedPath("/app/timetable")).toBe(true);
  });

  it("does not protect public or look-alike paths", () => {
    expect(isProtectedPath("/")).toBe(false);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/apple")).toBe(false);
  });
});

describe("isAuthPage", () => {
  it("matches only login and signup", () => {
    expect(isAuthPage("/login")).toBe(true);
    expect(isAuthPage("/signup")).toBe(true);
    expect(isAuthPage("/app")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps in-app paths, including query strings", () => {
    expect(safeNextPath("/app/tasks")).toBe("/app/tasks");
    expect(safeNextPath("/app/timetable?week=2")).toBe("/app/timetable?week=2");
  });

  it("falls back to /app for anything else", () => {
    expect(safeNextPath(undefined)).toBe("/app");
    expect(safeNextPath("")).toBe("/app");
    expect(safeNextPath("https://evil.com")).toBe("/app");
    expect(safeNextPath("//evil.com/app")).toBe("/app");
    expect(safeNextPath("/\\evil.com")).toBe("/app");
    expect(safeNextPath("/login")).toBe("/app");
    expect(safeNextPath("/apple")).toBe("/app");
  });
});
