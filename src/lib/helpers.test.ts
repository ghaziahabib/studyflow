import { describe, expect, it } from "vitest";
import { findOverlap, formatTimeRange, isClockTime, minutesOfDay, rangeMinutes, rangesOverlap } from "./clock";
import { addDays, daysBetween, formatCalendarDate, isIsoDate, nowInTimeZone, relativeDays, todayInTimeZone, weekdayOf } from "./dates";
import { formatMinutes, splitMinutes } from "./duration";

describe("dates", () => {
  it("validates ISO calendar dates", () => {
    expect(isIsoDate("2027-05-10")).toBe(true);
    expect(isIsoDate("2027-02-30")).toBe(false);
    expect(isIsoDate("10/05/2027")).toBe(false);
  });

  it("gives the local date and time in the student's timezone", () => {
    const now = new Date("2026-12-03T21:30:00Z");
    expect(nowInTimeZone("Europe/London", now)).toEqual({ date: "2026-12-03", time: "21:30" });
    expect(nowInTimeZone("Asia/Karachi", now)).toEqual({ date: "2026-12-04", time: "02:30" });
    expect(nowInTimeZone("UTC", new Date("2026-12-03T00:05:00Z"))).toEqual({ date: "2026-12-03", time: "00:05" });
  });

  it("adds days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("computes today in the student's timezone", () => {
    const now = new Date("2026-12-03T21:30:00Z");
    expect(todayInTimeZone("Europe/London", now)).toBe("2026-12-03");
    expect(todayInTimeZone("Asia/Karachi", now)).toBe("2026-12-04");
  });

  it("counts days between calendar dates, across DST and leap days", () => {
    expect(daysBetween("2026-12-03", "2026-12-10")).toBe(7);
    expect(daysBetween("2026-12-10", "2026-12-03")).toBe(-7);
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2); // UK clocks change 28 Mar
    expect(daysBetween("2028-02-28", "2028-03-01")).toBe(2); // leap year
  });

  it("formats a calendar date without shifting it", () => {
    expect(formatCalendarDate("2027-05-10")).toBe("Mon, 10 May 2027");
    expect(formatCalendarDate("2027-05-10", { year: false })).toBe("Mon, 10 May");
    expect(weekdayOf("2027-05-10")).toBe(1);
  });

  it("describes relative days", () => {
    expect(relativeDays(0)).toBe("today");
    expect(relativeDays(1)).toBe("tomorrow");
    expect(relativeDays(12)).toBe("in 12 days");
    expect(relativeDays(-3)).toBe("3 days ago");
  });
});

describe("clock", () => {
  it("parses and formats times", () => {
    expect(isClockTime("16:30")).toBe(true);
    expect(isClockTime("16:30:00")).toBe(true);
    expect(isClockTime("24:00")).toBe(true);
    expect(isClockTime("24:30")).toBe(false);
    expect(isClockTime("7:30")).toBe(false);
    expect(minutesOfDay("16:30:00")).toBe(990);
    expect(formatTimeRange("16:00:00", "18:30:00")).toBe("16:00–18:30");
    expect(formatTimeRange("00:00:00", "24:00:00")).toBe("All day");
    expect(rangeMinutes({ start_time: "16:00", end_time: "18:30" })).toBe(150);
  });

  it("detects overlapping ranges but allows touching ones", () => {
    const a = { start_time: "16:00", end_time: "18:00" };
    expect(rangesOverlap(a, { start_time: "17:00", end_time: "19:00" })).toBe(true);
    expect(rangesOverlap(a, { start_time: "15:00", end_time: "21:00" })).toBe(true);
    expect(rangesOverlap(a, { start_time: "18:00", end_time: "19:00" })).toBe(false);
    expect(rangesOverlap(a, { start_time: "14:00", end_time: "16:00" })).toBe(false);
  });

  it("finds overlaps only on the same weekday and ignores the slot being edited", () => {
    const slots = [
      { id: "a", weekday: 1, start_time: "16:00", end_time: "18:00" },
      { id: "b", weekday: 2, start_time: "16:00", end_time: "18:00" },
    ];
    expect(findOverlap({ weekday: 1, start_time: "17:00", end_time: "19:00" }, slots)?.id).toBe("a");
    expect(findOverlap({ weekday: 3, start_time: "17:00", end_time: "19:00" }, slots)).toBeUndefined();
    expect(findOverlap({ id: "a", weekday: 1, start_time: "15:00", end_time: "19:00" }, slots)).toBeUndefined();
  });
});

describe("duration", () => {
  it("splits and formats minutes", () => {
    expect(splitMinutes(95)).toEqual({ hours: 1, minutes: 35 });
    expect(formatMinutes(95)).toBe("1h 35m");
    expect(formatMinutes(120)).toBe("2h");
    expect(formatMinutes(45)).toBe("45m");
  });
});
