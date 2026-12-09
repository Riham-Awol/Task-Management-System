import { D, round2 } from "../calc/money.js";

const DAY = 86400000;
const AVG_MONTH_DAYS = 365.25 / 12;

/** Length of a period in months (inclusive dates), based on days. */
export function monthsBetween(start, end) {
  const days = Math.round((new Date(end) - new Date(start)) / DAY) + 1;
  return Math.max(0, Math.round((days / AVG_MONTH_DAYS) * 100) / 100);
}

/**
 * Average monthly spend from ledger rows within [start, end]. One-time items are
 * excluded so a single equipment purchase doesn't distort a recurring baseline.
 * rows: [{ date, baseAmount, isOneTime }]
 */
export function monthlyAverage(rows, start, end, { excludeOneTime = true } = {}) {
  const s = new Date(start), e = new Date(new Date(end).getTime() + DAY - 1);
  const included = rows.filter((r) => new Date(r.date) >= s && new Date(r.date) <= e && !(excludeOneTime && r.isOneTime));
  const excluded = rows.filter((r) => new Date(r.date) >= s && new Date(r.date) <= e && excludeOneTime && r.isOneTime);
  const total = included.reduce((acc, r) => acc.plus(D(r.baseAmount)), D(0));
  const months = monthsBetween(start, end);
  return {
    total: round2(total).toNumber(),
    months,
    monthly: months > 0 ? round2(total.div(months)).toNumber() : 0,
    count: included.length,
    excludedOneTime: round2(excluded.reduce((acc, r) => acc.plus(D(r.baseAmount)), D(0))).toNumber(),
  };
}

/**
 * Realized savings over a verification period.
 *   adjusted baseline = baseline monthly × volume factor (scales the old cost to today's volume)
 *   monthly reduction = adjusted baseline − actual monthly
 *   recurring realized = monthly reduction × months verified
 *   net savings        = recurring realized + one-time savings − implementation cost
 *   annualized         = monthly reduction × 12 (a projection, valid only if the reduction is sustained)
 */
export function computeVerification({ baselineMonthly, actualMonthly, volumeFactor = 1, months, oneTimeSavings = 0, implementationCost = 0 }) {
  if (!(Number(months) > 0)) throw new Error("Verification period must be longer than zero months.");
  if (!(Number(volumeFactor) > 0)) throw new Error("Volume factor must be positive.");
  const adjustedBaseline = D(baselineMonthly).times(D(volumeFactor));
  const monthlyReduction = adjustedBaseline.minus(D(actualMonthly));
  const recurringRealized = monthlyReduction.times(D(months));
  const gross = recurringRealized.plus(D(oneTimeSavings));
  const net = gross.minus(D(implementationCost));
  const r = (x) => round2(x).toNumber();
  return {
    adjustedBaseline: r(adjustedBaseline),
    monthlyReduction: r(monthlyReduction),
    recurringRealized: r(recurringRealized),
    oneTimeSavings: r(D(oneTimeSavings)),
    implementationCost: r(D(implementationCost)),
    grossSavings: r(gross),
    netSavings: r(net),
    annualizedRecurring: r(monthlyReduction.times(12)),
    explanation:
      `Baseline ${r(D(baselineMonthly))}/month × volume factor ${D(volumeFactor).toString()} = ${r(adjustedBaseline)}/month. ` +
      `Actual ${r(D(actualMonthly))}/month → reduction ${r(monthlyReduction)}/month × ${D(months).toString()} month(s) = ${r(recurringRealized)}. ` +
      `+ one-time ${r(D(oneTimeSavings))} − implementation ${r(D(implementationCost))} = net ${r(net)}. ` +
      `Annualized recurring ${r(monthlyReduction.times(12))} assumes the reduction is sustained.`,
  };
}

/** Do two date ranges overlap (inclusive)? */
export function periodsOverlap(aStart, aEnd, bStart, bEnd) {
  return new Date(aStart) <= new Date(bEnd) && new Date(bStart) <= new Date(aEnd);
}

/**
 * Double-counting guard: a verified saving on the same cost target must not
 * overlap an existing verified one in time.
 * existing: [{ id, targetType, targetId, verifyStart, verifyEnd, status }]
 */
export function findDoubleCount(existing, { targetType, targetId, verifyStart, verifyEnd, excludeId }) {
  if (!targetType || !targetId) return null;
  return (
    existing.find(
      (v) => v.id !== excludeId && v.status === "VERIFIED" && v.targetType === targetType && v.targetId === targetId && periodsOverlap(v.verifyStart, v.verifyEnd, verifyStart, verifyEnd),
    ) || null
  );
}

// ───────── opportunity lifecycle ─────────

export const OPPORTUNITY_STATUSES = ["NEW", "UNDER_REVIEW", "APPROVED", "REJECTED", "IN_PROGRESS", "IMPLEMENTED", "VERIFIED", "CLOSED"];

/** Allowed manual transitions. VERIFIED is reached only through an approved savings verification. */
export const TRANSITIONS = {
  NEW: ["UNDER_REVIEW", "REJECTED", "CLOSED"],
  UNDER_REVIEW: ["APPROVED", "REJECTED"],
  APPROVED: ["IN_PROGRESS", "CLOSED"],
  REJECTED: ["UNDER_REVIEW", "CLOSED"],
  IN_PROGRESS: ["IMPLEMENTED", "APPROVED"],
  IMPLEMENTED: ["IN_PROGRESS"],
  VERIFIED: ["CLOSED"],
  CLOSED: [],
};

/** Permission needed to move INTO a status, and whether a reason is mandatory. */
export const TRANSITION_RULES = {
  UNDER_REVIEW: { perm: "savings.manage", reason: false },
  APPROVED: { perm: "savings.approve", reason: false },
  REJECTED: { perm: "savings.approve", reason: true },
  IN_PROGRESS: { perm: "savings.manage", ownerMay: true, reason: false },
  IMPLEMENTED: { perm: "savings.manage", ownerMay: true, reason: false },
  CLOSED: { perm: "savings.approve", reason: true },
};

/**
 * Validate a status change. Returns null when allowed or an error message.
 * actor: { perms:Set, userId }, opp: { status, ownerId }
 */
export function checkTransition(opp, to, actor, reason) {
  if (to === "VERIFIED") return "Opportunities become Verified only when a savings verification is approved.";
  if (!(TRANSITIONS[opp.status] || []).includes(to)) return `Cannot move from ${opp.status} to ${to}.`;
  const rule = TRANSITION_RULES[to];
  const allowed = actor.perms.has(rule.perm) || (rule.ownerMay && opp.ownerId && opp.ownerId === actor.userId);
  if (!allowed) return "You do not have permission to make this change.";
  // reopening (moving backwards) always needs a reason
  const backwards = OPPORTUNITY_STATUSES.indexOf(to) < OPPORTUNITY_STATUSES.indexOf(opp.status) && to !== "CLOSED";
  if ((rule.reason || backwards) && !String(reason || "").trim()) return "A reason is required for this change.";
  return null;
}

/** Which savings bucket an opportunity's estimate belongs to. Verified money comes from verifications only. */
export function savingsBucket(status) {
  if (["NEW", "UNDER_REVIEW"].includes(status)) return "identified";
  if (["APPROVED", "IN_PROGRESS"].includes(status)) return "approved";
  if (status === "IMPLEMENTED") return "implemented";
  if (status === "VERIFIED") return "verified";
  return "excluded"; // REJECTED, CLOSED
}
