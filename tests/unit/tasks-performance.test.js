import { describe, it, expect } from "vitest";
import { isOverdue, daysOverdue, completedOnTime, milestoneProgress, nextOccurrence, extractMentionHandles, createsCycle } from "@/lib/calc/tasks";
import { employeeMetrics, workloadBand } from "@/lib/calc/performance";

const now = new Date("2026-06-10T12:00:00Z");

describe("deadline tracking", () => {
  it("detects overdue only after the due day has passed", () => {
    expect(isOverdue({ dueDate: "2026-06-10", category: "TODO" }, now)).toBe(false);
    expect(isOverdue({ dueDate: "2026-06-09", category: "TODO" }, now)).toBe(true);
    expect(isOverdue({ dueDate: "2026-06-01", category: "DONE" }, now)).toBe(false);
    expect(isOverdue({ dueDate: null, category: "TODO" }, now)).toBe(false);
  });
  it("counts days overdue", () => {
    expect(daysOverdue({ dueDate: "2026-06-07", category: "IN_PROGRESS" }, now)).toBe(3);
    expect(daysOverdue({ dueDate: "2026-06-12", category: "IN_PROGRESS" }, now)).toBe(0);
  });
  it("judges completion against the due day", () => {
    expect(completedOnTime({ completedAt: "2026-06-10T23:00:00Z", dueDate: "2026-06-10" })).toBe(true);
    expect(completedOnTime({ completedAt: "2026-06-11T00:30:00Z", dueDate: "2026-06-10" })).toBe(false);
  });
});

describe("milestone progress", () => {
  it("auto-calculates from tasks and respects manual mode", () => {
    const tasks = [{ category: "DONE" }, { category: "DONE" }, { category: "TODO" }, { category: "CANCELLED" }];
    expect(milestoneProgress({ progressMode: "AUTO", tasks })).toBe(67);
    expect(milestoneProgress({ progressMode: "MANUAL", manualProgress: 40, tasks })).toBe(40);
    expect(milestoneProgress({ progressMode: "MANUAL", manualProgress: 140 })).toBe(100);
    expect(milestoneProgress({ progressMode: "AUTO", approvalStatus: "APPROVED", tasks })).toBe(100);
  });
});

describe("helpers", () => {
  it("computes next recurrence", () => {
    expect(nextOccurrence("2026-01-31T00:00:00Z", { frequency: "WEEKLY", interval: 2 }).toISOString()).toBe("2026-02-14T00:00:00.000Z");
    expect(nextOccurrence("2026-01-01", { frequency: "DAILY", until: "2026-01-01" })).toBeNull();
  });
  it("extracts mentions", () => {
    expect(extractMentionHandles("hi @alice and @bob.smith. email a@b.com")).toEqual(["alice", "bob.smith"]);
  });
  it("detects dependency cycles", () => {
    const edges = [{ taskId: "b", dependsOnId: "a" }, { taskId: "c", dependsOnId: "b" }];
    expect(createsCycle(edges, "a", "c")).toBe(true);
    expect(createsCycle(edges, "c", "a")).toBe(false);
    expect(createsCycle(edges, "a", "a")).toBe(true);
  });
});

describe("employee performance", () => {
  const tasks = [
    { category: "DONE", dueDate: "2026-06-05", completedAt: "2026-06-04", createdAt: "2026-06-01", reopenCount: 0 },
    { category: "DONE", dueDate: "2026-06-05", completedAt: "2026-06-08", createdAt: "2026-06-01", reopenCount: 1 },
    { category: "DONE", dueDate: "2026-06-05", completedAt: "2026-06-08", createdAt: "2026-06-02", delays: [{ category: "CLIENT_DECISION" }] },
    { category: "TODO", dueDate: "2026-06-01", estimatedHours: 8 },
    { category: "IN_PROGRESS", dueDate: "2026-06-01", estimatedHours: 4, blockedByDependency: true },
    { category: "REVIEW", dueDate: "2026-06-20", reviewStatus: "PENDING", estimatedHours: 2 },
    { category: "CANCELLED", dueDate: "2026-06-01" },
  ];
  it("computes factual metrics and excuses delays outside the employee's control", () => {
    const m = employeeMetrics({ tasks, minutes: 750, capacityHours: 40, now });
    expect(m.assigned).toBe(7);
    expect(m.completed).toBe(3);
    expect(m.completedOnTime).toBe(1);
    expect(m.completedLate).toBe(1);
    expect(m.completedLateExcused).toBe(1);
    expect(m.overdue).toBe(1);
    expect(m.overdueExcused).toBe(1);
    expect(m.awaitingReview).toBe(1);
    expect(m.reopened).toBe(1);
    expect(m.hoursLogged).toBe(12.5);
    expect(m.openEstimatedHours).toBe(14);
    expect(m.onTimeRate).toBe(50);
    expect(m.workloadPct).toBe(35);
    expect(m.avgCompletionDays).toBeCloseTo(5.3, 1);
  });
  it("handles empty input", () => {
    const m = employeeMetrics({ tasks: [] });
    expect(m.onTimeRate).toBeNull();
    expect(m.avgCompletionDays).toBeNull();
  });
  it("bands workload", () => {
    expect(workloadBand(120)).toBe("over");
    expect(workloadBand(85)).toBe("high");
    expect(workloadBand(null)).toBe("unknown");
  });
});
