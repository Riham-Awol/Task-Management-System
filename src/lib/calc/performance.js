import { EXCUSED_DELAY_CATEGORIES } from "../constants.js";
import { completedOnTime, isOverdue } from "./tasks.js";

const DAY = 86400000;

function isExcused(task) {
  return (task.delays || []).some((d) => EXCUSED_DELAY_CATEGORIES.includes(d.category)) || !!task.blockedByDependency;
}

/**
 * Objective, factual per-employee metrics. No scores or rankings.
 * tasks: [{ category, dueDate, completedAt, startDate, assignedAt, createdAt,
 *           reviewStatus, reopenCount, estimatedHours, delays:[{category}], blockedByDependency }]
 */
export function employeeMetrics({ tasks = [], minutes = 0, capacityHours = 40, now = new Date() }) {
  const m = {
    assigned: tasks.length,
    completed: 0,
    completedOnTime: 0,
    completedLate: 0,
    completedLateExcused: 0,
    overdue: 0,
    overdueExcused: 0,
    open: 0,
    awaitingReview: 0,
    reopened: 0,
    avgCompletionDays: null,
    hoursLogged: Math.round((minutes / 60) * 10) / 10,
    openEstimatedHours: 0,
    onTimeRate: null,
    workloadPct: null,
  };
  let durTotal = 0, durCount = 0;
  for (const t of tasks) {
    if (t.reopenCount > 0) m.reopened++;
    if (t.reviewStatus === "PENDING") m.awaitingReview++;
    if (t.category === "CANCELLED") continue;
    if (t.category === "DONE" && t.completedAt) {
      m.completed++;
      const onTime = completedOnTime(t);
      if (onTime) m.completedOnTime++;
      else if (isExcused(t)) m.completedLateExcused++;
      else m.completedLate++;
      const start = t.startDate || t.assignedAt || t.createdAt;
      if (start) {
        const d = (new Date(t.completedAt) - new Date(start)) / DAY;
        if (d >= 0) { durTotal += d; durCount++; }
      }
    } else {
      m.open++;
      m.openEstimatedHours += Number(t.estimatedHours || 0);
      if (isOverdue(t, now)) {
        if (isExcused(t)) m.overdueExcused++;
        else m.overdue++;
      }
    }
  }
  if (durCount) m.avgCompletionDays = Math.round((durTotal / durCount) * 10) / 10;
  const judged = m.completedOnTime + m.completedLate;
  if (judged) m.onTimeRate = Math.round((m.completedOnTime / judged) * 1000) / 10;
  m.openEstimatedHours = Math.round(m.openEstimatedHours * 10) / 10;
  if (capacityHours > 0) m.workloadPct = Math.round((m.openEstimatedHours / capacityHours) * 100);
  return m;
}

/** Workload band for capacity views. */
export function workloadBand(pctValue) {
  if (pctValue === null || pctValue === undefined) return "unknown";
  if (pctValue > 100) return "over";
  if (pctValue >= 80) return "high";
  if (pctValue >= 40) return "balanced";
  return "light";
}
