import { describe, it, expect } from "vitest";
import { workdaysBetween, daysOffInRange, availableCapacity, awayOn, weekStart, toDay, addDays } from "@/lib/calc/availability";

const D = (s) => new Date(`${s}T00:00:00Z`);
// 2026-12-14 is a Monday
const mon = D("2026-12-14"), fri = D("2026-12-18"), sun = D("2026-12-20");

describe("availability", () => {
  it("counts weekdays only", () => {
    expect(workdaysBetween(mon, sun)).toBe(5);
    expect(workdaysBetween(D("2026-12-19"), sun)).toBe(0);
  });

  it("counts own time off and holidays once each", () => {
    const entries = [
      { userId: "a", startDate: D("2026-12-15"), endDate: D("2026-12-16") },
      { userId: null, startDate: D("2026-12-16"), endDate: D("2026-12-16") }, // holiday overlapping a's leave
      { userId: "b", startDate: D("2026-12-14"), endDate: D("2026-12-30") },
    ];
    expect(daysOffInRange(entries, "a", mon, sun)).toBe(2);
    expect(daysOffInRange(entries, "c", mon, sun)).toBe(1); // holiday only
    expect(daysOffInRange(entries, "b", mon, sun)).toBe(5);
  });

  it("ignores weekends inside a leave range", () => {
    const entries = [{ userId: "a", startDate: D("2026-12-18"), endDate: D("2026-12-21") }]; // Fri..Mon
    expect(daysOffInRange(entries, "a", mon, sun)).toBe(1);
  });

  it("scales weekly capacity to available days", () => {
    const entries = [{ userId: "a", startDate: D("2026-12-15"), endDate: D("2026-12-16") }];
    expect(availableCapacity(40, entries, "a", mon, fri)).toBe(24);
    expect(availableCapacity(40, [], "a", mon, fri)).toBe(40);
    expect(availableCapacity(0, [], "a", mon, fri)).toBe(0);
  });

  it("prefers a person's own entry over a holiday on the same day", () => {
    const own = { userId: "a", kind: "VACATION", startDate: D("2026-12-16"), endDate: D("2026-12-16") };
    const hol = { userId: null, kind: "HOLIDAY", startDate: D("2026-12-16"), endDate: D("2026-12-16") };
    expect(awayOn([hol, own], "a", D("2026-12-16"))).toBe(own);
    expect(awayOn([hol, own], "z", D("2026-12-16"))).toBe(hol);
    expect(awayOn([hol, own], "a", D("2026-12-17"))).toBe(null);
  });

  it("normalizes to UTC days and finds the week start", () => {
    expect(toDay(new Date("2026-12-16T23:30:00Z")).toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(weekStart(D("2026-12-20")).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(weekStart(mon).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(addDays(mon, 7).toISOString()).toBe("2026-12-21T00:00:00.000Z");
  });
});
