import { describe, it, expect } from "vitest";
import { computeProjectHealth, projectProgress } from "@/lib/calc/health";
import { crossedThresholds, newBudgetAlerts, deadlineBudgetRisk } from "@/lib/calc/budget";

const now = new Date("2026-06-10T12:00:00Z");
const base = { status: "IN_PROGRESS", now, progress: 50, startDate: "2026-05-01", deadline: "2026-08-01", tasks: { total: 20, open: 10, overdue: 0 }, milestones: [], budget: 1000, actualCost: 300, lastActivityAt: "2026-06-09" };

describe("project health", () => {
  it("is healthy when on track", () => {
    const r = computeProjectHealth(base);
    expect(r.health).toBe("HEALTHY");
    expect(r.reasons[0].code).toBe("ON_TRACK");
  });
  it("is delayed when the deadline has passed", () => {
    const r = computeProjectHealth({ ...base, deadline: "2026-06-01" });
    expect(r.health).toBe("DELAYED");
    expect(r.reasons.map((x) => x.code)).toContain("DEADLINE_PASSED");
  });
  it("is delayed with significant overdue work", () => {
    expect(computeProjectHealth({ ...base, tasks: { total: 20, open: 10, overdue: 6 } }).health).toBe("DELAYED");
  });
  it("is at risk with some overdue work, explaining why", () => {
    const r = computeProjectHealth({ ...base, tasks: { total: 20, open: 10, overdue: 2 } });
    expect(r.health).toBe("AT_RISK");
    expect(r.reasons[0].message).toMatch(/2 overdue/);
  });
  it("flags over budget and budget burn", () => {
    expect(computeProjectHealth({ ...base, actualCost: 1200 }).reasons.map((r) => r.code)).toContain("OVER_BUDGET");
    expect(computeProjectHealth({ ...base, actualCost: 950 }).reasons.map((r) => r.code)).toContain("BUDGET_BURN");
  });
  it("flags missed milestones, near deadline, behind schedule and inactivity", () => {
    const r = computeProjectHealth({ ...base, progress: 10, deadline: "2026-06-20", milestones: [{ title: "Alpha", deadline: "2026-06-01", approvalStatus: "SUBMITTED" }], lastActivityAt: "2026-05-01" });
    const codes = r.reasons.map((x) => x.code);
    expect(codes).toEqual(expect.arrayContaining(["MISSED_MILESTONES", "DEADLINE_NEAR", "BEHIND_SCHEDULE", "NO_RECENT_ACTIVITY"]));
    expect(r.health).toBe("AT_RISK");
  });
  it("respects on hold, cancelled and completed", () => {
    expect(computeProjectHealth({ ...base, status: "ON_HOLD", deadline: "2026-01-01" }).health).toBe("ON_HOLD");
    expect(computeProjectHealth({ ...base, status: "CANCELLED" }).health).toBe("CANCELLED");
    expect(computeProjectHealth({ ...base, status: "COMPLETED", milestones: [{ approvalStatus: "APPROVED" }] }).health).toBe("COMPLETED");
    expect(computeProjectHealth({ ...base, status: "DELIVERED", milestones: [{ approvalStatus: "SUBMITTED" }] }).health).toBe("AT_RISK");
  });
  it("uses configurable thresholds", () => {
    const r = computeProjectHealth({ ...base, tasks: { total: 20, open: 10, overdue: 2 }, settings: { healthDelayedOverduePct: 5 } });
    expect(r.health).toBe("DELAYED");
  });
  it("computes progress from tasks, falling back to milestones", () => {
    expect(projectProgress({ tasks: [{ category: "DONE" }, { category: "TODO" }, { category: "CANCELLED" }] })).toBe(50);
    expect(projectProgress({ tasks: [], milestones: [{ approvalStatus: "APPROVED" }, { approvalStatus: "DRAFT" }] })).toBe(50);
    expect(projectProgress({})).toBe(0);
  });
});

describe("budget thresholds", () => {
  it("fires thresholds at 50/75/90 and only above 100", () => {
    expect(crossedThresholds({ actualCost: 49.99, budget: 100 })).toEqual([]);
    expect(crossedThresholds({ actualCost: 50, budget: 100 })).toEqual([50]);
    expect(crossedThresholds({ actualCost: 90, budget: 100 })).toEqual([50, 75, 90]);
    expect(crossedThresholds({ actualCost: 100, budget: 100 })).toEqual([50, 75, 90]);
    expect(crossedThresholds({ actualCost: 100.01, budget: 100 })).toEqual([50, 75, 90, 100]);
  });
  it("supports custom thresholds and zero budgets", () => {
    expect(crossedThresholds({ actualCost: 65, budget: 100, thresholds: [60, 80] })).toEqual([60]);
    expect(crossedThresholds({ actualCost: 65, budget: 0 })).toEqual([]);
  });
  it("only returns new alerts", () => {
    expect(newBudgetAlerts({ actualCost: 80, budget: 100, thresholds: [50, 75, 90, 100], alreadyAlerted: ["BUDGET_50"] })).toEqual(["BUDGET_75"]);
  });
  it("detects approaching deadline with insufficient budget", () => {
    expect(deadlineBudgetRisk({ deadline: "2026-06-15", budget: 1000, actualCost: 900, progressPct: 50, now })).toBe(true);
    expect(deadlineBudgetRisk({ deadline: "2026-06-15", budget: 1000, actualCost: 300, progressPct: 50, now })).toBe(false);
    expect(deadlineBudgetRisk({ deadline: "2026-09-15", budget: 1000, actualCost: 990, progressPct: 10, now })).toBe(false);
  });
});
