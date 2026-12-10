import { describe, it, expect } from "vitest";
import { cleanViewQuery, sameView } from "@/lib/view-query";
import { summarizeRatings, editableUntil } from "@/lib/calc/feedback";

describe("saved view queries", () => {
  it("keeps known keys in a fixed order and drops the rest", () => {
    expect(cleanViewQuery("?q=login&scope=my&x=1&status=")).toBe("scope=my&q=login");
    expect(cleanViewQuery("q=" + "a".repeat(500)).length).toBe(2 + 120);
    expect(cleanViewQuery("")).toBe("");
  });
  it("compares views regardless of parameter order or noise", () => {
    expect(sameView("priority=HIGH&scope=my", "scope=my&priority=HIGH&utm=x")).toBe(true);
    expect(sameView("priority=HIGH", "priority=LOW")).toBe(false);
  });
});

describe("client rating summary", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const ago = (d) => new Date(now.getTime() - d * 86400000);
  it("averages the last 90 days and compares with the 90 before", () => {
    const s = summarizeRatings([{ rating: 5, createdAt: ago(1) }, { rating: 4, createdAt: ago(80) }, { rating: 2, createdAt: ago(100) }, { rating: 1, createdAt: ago(300) }], now);
    expect(s).toMatchObject({ average: 4.5, previous: 2, count: 2, change: 2.5, distribution: [0, 0, 0, 1, 1] });
  });
  it("has no average or change without ratings", () => {
    expect(summarizeRatings([], now)).toMatchObject({ average: null, previous: null, count: 0, change: null });
  });
  it("lets a rating be changed for 30 days", () => {
    expect(editableUntil("2026-12-01T00:00:00Z").toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });
});

