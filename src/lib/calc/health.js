import { pct } from "./money.js";
import { daysUntil, startOfDayUTC } from "./tasks.js";
import { DEFAULT_ORG_SETTINGS } from "../constants.js";

const RANK = { HEALTHY: 0, AT_RISK: 1, DELAYED: 2 };

/**
 * Calculate a project's health from real data and explain why.
 *
 * input: {
 *   status, startDate, deadline, now,
 *   progress (0-100), tasks: { total, open, overdue },
 *   milestones: [{ title, deadline, approvalStatus }],
 *   budget, actualCost, lastActivityAt, settings
 * }
 * returns { health: HEALTHY|AT_RISK|DELAYED|ON_HOLD|COMPLETED|CANCELLED, reasons: [{code, severity, message}] }
 */
export function computeProjectHealth(input) {
  const {
    status,
    startDate,
    deadline,
    now = new Date(),
    progress = 0,
    tasks = { total: 0, open: 0, overdue: 0 },
    milestones = [],
    budget = 0,
    actualCost = 0,
    lastActivityAt,
  } = input;
  const s = { ...DEFAULT_ORG_SETTINGS, ...(input.settings || {}) };
  const reasons = [];
  const add = (severity, code, message) => reasons.push({ severity, code, message });

  if (status === "CANCELLED") return { health: "CANCELLED", reasons: [{ severity: "INFO", code: "CANCELLED", message: "Project was cancelled." }] };
  if (status === "ON_HOLD") return { health: "ON_HOLD", reasons: [{ severity: "INFO", code: "ON_HOLD", message: "Project is intentionally paused." }] };

  const unapproved = milestones.filter((m) => m.approvalStatus !== "APPROVED");
  if (status === "COMPLETED" || status === "DELIVERED") {
    if (unapproved.length === 0) return { health: "COMPLETED", reasons: [{ severity: "INFO", code: "COMPLETED", message: "All deliverables approved and project completed." }] };
    add("AT_RISK", "UNAPPROVED_ON_COMPLETION", `Marked ${status === "DELIVERED" ? "delivered" : "completed"} but ${unapproved.length} milestone(s) are not approved.`);
  } else {
    // Deadline
    const dDays = daysUntil(deadline, now);
    if (dDays !== null && dDays < 0) {
      add("DELAYED", "DEADLINE_PASSED", `Deadline passed ${-dDays} day(s) ago with progress at ${progress}%.`);
    } else if (dDays !== null && dDays <= s.deadlineWarningDays && progress < 80) {
      add("AT_RISK", "DEADLINE_NEAR", `Deadline in ${dDays} day(s) but only ${progress}% complete.`);
    }

    // Schedule vs progress
    if (startDate && deadline && dDays !== null && dDays >= 0) {
      const total = startOfDayUTC(deadline) - startOfDayUTC(startDate);
      const elapsed = startOfDayUTC(now) - startOfDayUTC(startDate);
      if (total > 0 && elapsed > 0) {
        const elapsedPct = Math.min(100, Math.round((elapsed / total) * 100));
        if (elapsedPct - progress >= 25) add("AT_RISK", "BEHIND_SCHEDULE", `${elapsedPct}% of the schedule has elapsed but only ${progress}% of work is complete.`);
      }
    }

    // Overdue work
    if (tasks.overdue > 0) {
      const overduePct = pct(tasks.overdue, Math.max(tasks.total, 1)) ?? 0;
      if (overduePct >= s.healthDelayedOverduePct) add("DELAYED", "OVERDUE_WORK", `${tasks.overdue} overdue task(s) — ${overduePct}% of all tasks.`);
      else if (overduePct >= s.healthAtRiskOverduePct || tasks.overdue >= 3) add("AT_RISK", "OVERDUE_TASKS", `${tasks.overdue} overdue task(s) (${overduePct}% of tasks).`);
    }

    // Missed milestones
    const missed = unapproved.filter((m) => m.deadline && startOfDayUTC(now) > startOfDayUTC(m.deadline));
    if (missed.length) add("AT_RISK", "MISSED_MILESTONES", `${missed.length} milestone(s) past deadline without approval: ${missed.slice(0, 3).map((m) => m.title).join(", ")}.`);

    // Inactivity
    if (lastActivityAt) {
      const idle = Math.round((startOfDayUTC(now) - startOfDayUTC(lastActivityAt)) / 86400000);
      if (idle >= s.inactivityDays) add("AT_RISK", "NO_RECENT_ACTIVITY", `No recorded activity for ${idle} days.`);
    }
  }

  // Budget
  const util = pct(actualCost, budget);
  if (util !== null) {
    if (util > 100) add("AT_RISK", "OVER_BUDGET", `Approved expenses are ${util}% of budget (over budget).`);
    else if (util >= 90 && progress < 90) add("AT_RISK", "BUDGET_BURN", `${util}% of budget used with ${progress}% of work complete.`);
  }

  let health = "HEALTHY";
  for (const r of reasons) if (RANK[r.severity] > RANK[health]) health = r.severity;
  if (health === "HEALTHY" && reasons.length === 0) reasons.push({ severity: "INFO", code: "ON_TRACK", message: "Schedule, work and budget are on track." });
  return { health, reasons };
}

export function projectProgress({ tasks = [], milestones = [] }) {
  const relevant = tasks.filter((t) => t.category !== "CANCELLED");
  if (relevant.length) return Math.round((relevant.filter((t) => t.category === "DONE").length / relevant.length) * 100);
  if (milestones.length) return Math.round((milestones.filter((m) => m.approvalStatus === "APPROVED").length / milestones.length) * 100);
  return 0;
}
