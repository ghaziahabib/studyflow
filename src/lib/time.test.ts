import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatTime, isValidTimeZone, normaliseTimeZone } from "./time";

// 2026-12-03 21:30 UTC is already 4 Dec in Karachi (UTC+5) but still 3 Dec in London.
const instant = "2026-12-03T21:30:00Z";

describe("timezone validation", () => {
  it("accepts IANA zones and rejects junk", () => {
    expect(isValidTimeZone("Asia/Karachi")).toBe(true);
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone(undefined)).toBe(false);
  });

  it("falls back to UTC", () => {
    expect(normaliseTimeZone("Mars/Olympus")).toBe("UTC");
    expect(normaliseTimeZone("Asia/Dubai")).toBe("Asia/Dubai");
  });
});

describe("formatting in the student's timezone", () => {
  it("shifts the calendar day across zones", () => {
    expect(formatDate(instant, "Europe/London")).toBe("Thu, 3 Dec 2026");
    expect(formatDate(instant, "Asia/Karachi")).toBe("Fri, 4 Dec 2026");
  });

  it("uses a 24-hour clock", () => {
    expect(formatTime(instant, "UTC")).toBe("21:30");
    expect(formatTime(instant, "Asia/Karachi")).toBe("02:30");
  });

  it("combines date and time", () => {
    expect(formatDateTime(instant, "Asia/Karachi")).toBe("Fri, 4 Dec 2026, 02:30");
  });
});
