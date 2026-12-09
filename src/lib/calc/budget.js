import { D, pct } from "./money.js";
import { daysUntil } from "./tasks.js";

/**
 * Budget thresholds reached by the current spend.
 * Thresholds below 100 fire when utilization is >= the threshold;
 * thresholds of 100 or more fire only when spend *exceeds* the threshold.
 */
export function crossedThresholds({ actualCost, budget, thresholds = [50, 75, 90, 100] }) {
  const utilization = pct(actualCost, budget, 4);
  if (utilization === null) return [];
  return [...thresholds]
    .sort((a, b) => a - b)
    .filter((t) => (t < 100 ? utilization >= t : utilization > t));
}

/** Thresholds crossed that have not been alerted yet (`alreadyAlerted` like ['BUDGET_50']). */
export function newBudgetAlerts({ actualCost, budget, thresholds, alreadyAlerted = [] }) {
  return crossedThresholds({ actualCost, budget, thresholds })
    .map((t) => `BUDGET_${t}`)
    .filter((k) => !alreadyAlerted.includes(k));
}

/**
 * Approaching deadline with insufficient remaining budget: the project is within
 * `warningDays` of its deadline and the share of budget left is lower than the
 * share of work left (or below `lowRemainingPct`).
 */
export function deadlineBudgetRisk({ deadline, budget, actualCost, progressPct, warningDays = 14, lowRemainingPct = 15, now = new Date() }) {
  const b = D(budget);
  if (!deadline || b.lte(0)) return false;
  const days = daysUntil(deadline, now);
  if (days === null || days < 0 || days > warningDays) return false;
  const remainingPct = pct(b.minus(D(actualCost)), b);
  const remainingWorkPct = 100 - (progressPct || 0);
  if (remainingWorkPct <= 0) return false;
  return remainingPct < remainingWorkPct || remainingPct < lowRemainingPct;
}

export function budgetAlertLabel(kind) {
  if (kind === "DEADLINE_BUDGET") return "Approaching deadline with insufficient remaining budget";
  const t = Number(kind.replace("BUDGET_", ""));
  return t >= 100 ? `Expenses exceeded ${t === 100 ? "the budget" : `${t}% of budget`}` : `Expenses reached ${t}% of budget`;
}
