import { prisma } from "@/lib/db";
import { D, round2 } from "@/lib/calc/money";
import { savingsBucket } from "@/lib/cost/savings";
import { costScope, seesAll } from "./common";
import { budgetsWithSpend, listSubscriptions } from "./spend";

const DAY = 86400000;
const r = (x) => round2(D(x)).toNumber();
const monthKey = (d) => new Date(d).toISOString().slice(0, 7);

/**
 * Executive cost overview — every number is computed from stored records.
 * Estimated savings and verified savings are reported separately and never mixed.
 */
export async function costOverview(ctx, { months = 12, now = new Date() } = {}) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  const where = costScope(ctx, { deletedAt: null, date: { gte: start, lte: now } });
  const [txs, findings, opps, verifications, budgets, subs, pendingInvoices] = await Promise.all([
    prisma.spendTransaction.findMany({ where, select: { date: true, baseAmount: true, category: true, departmentId: true, supplierId: true, department: { select: { name: true } }, supplier: { select: { name: true } } } }),
    prisma.costFinding.findMany({ where: costScope(ctx, { status: "OPEN" }), select: { type: true, impactAmount: true, confidence: true, departments: true } }),
    prisma.savingsOpportunity.findMany({ where: costScope(ctx), select: { status: true, estimatedMonthlySavings: true, estimatedOneTimeSavings: true, estimatedImplementationCost: true, departmentId: true } }),
    prisma.savingsVerification.findMany({ where: { orgId: ctx.orgId, status: "VERIFIED", opportunity: costScope(ctx) }, select: { netSavings: true, annualizedRecurring: true, monthlyReduction: true, oneTimeSavings: true, implementationCost: true, verifiedAt: true } }),
    budgetsWithSpend(ctx),
    listSubscriptions(ctx),
    prisma.supplierInvoice.count({ where: costScope(ctx, { status: "DISCREPANCY" }) }),
  ]);

  const keys = [];
  for (let i = 0; i < months; i++) keys.push(monthKey(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1))));
  const byMonth = Object.fromEntries(keys.map((k) => [k, D(0)]));
  const byCategory = {}, byDept = {}, bySupplier = {};
  let total = D(0);
  for (const t of txs) {
    const a = D(t.baseAmount);
    total = total.plus(a);
    const k = monthKey(t.date);
    if (k in byMonth) byMonth[k] = byMonth[k].plus(a);
    byCategory[t.category] = (byCategory[t.category] || D(0)).plus(a);
    const dn = t.department?.name || "Unassigned";
    byDept[dn] = (byDept[dn] || D(0)).plus(a);
    if (t.supplierId) bySupplier[t.supplier.name] = (bySupplier[t.supplier.name] || D(0)).plus(a);
  }
  const sorted = (o) => Object.entries(o).map(([name, v]) => ({ name, value: r(v) })).sort((a, b) => b.value - a.value);

  // The current month is partial: compare the last two COMPLETE months instead.
  const thisMonth = byMonth[keys[keys.length - 1]] || D(0);
  const lastMonth = byMonth[keys[keys.length - 2]] || D(0);
  const prevMonth = byMonth[keys[keys.length - 3]] || D(0);

  // Savings pipeline: annualized ESTIMATES per stage; verified uses verification records only.
  const pipeline = { identified: D(0), approved: D(0), implemented: D(0) };
  const counts = { identified: 0, approved: 0, implemented: 0, verified: 0, excluded: 0 };
  for (const o of opps) {
    const b = savingsBucket(o.status);
    counts[b]++;
    if (b in pipeline) pipeline[b] = pipeline[b].plus(D(o.estimatedMonthlySavings).times(12)).plus(D(o.estimatedOneTimeSavings));
  }
  const verified = verifications.reduce((acc, v) => ({ net: acc.net.plus(D(v.netSavings)), annualized: acc.annualized.plus(D(v.annualizedRecurring)), oneTime: acc.oneTime.plus(D(v.oneTimeSavings)), cost: acc.cost.plus(D(v.implementationCost)) }), { net: D(0), annualized: D(0), oneTime: D(0), cost: D(0) });

  const leakage = {};
  for (const f of findings) {
    leakage[f.type] ||= { type: f.type, count: 0, impact: D(0) };
    leakage[f.type].count++;
    if (f.impactAmount) leakage[f.type].impact = leakage[f.type].impact.plus(D(f.impactAmount));
  }
  const crossDept = findings.filter((f) => f.departments.length > 2).length;

  return {
    currency: ctx.org.baseCurrency,
    scope: seesAll(ctx) ? "organization" : "department",
    period: { start, end: now, months },
    totalSpend: r(total),
    monthlySpend: keys.map((k) => ({ month: k, value: r(byMonth[k]) })),
    thisMonth: r(thisMonth),
    lastMonth: r(lastMonth),
    lastFullMonth: { month: keys[keys.length - 2], value: r(lastMonth) },
    monthChangePct: prevMonth.gt(0) ? r(lastMonth.minus(prevMonth).div(prevMonth).times(100)) : null,
    byCategory: sorted(byCategory),
    byDepartment: sorted(byDept),
    topSuppliers: sorted(bySupplier).slice(0, 10),
    findings: { open: findings.length, high: findings.filter((f) => f.confidence === "HIGH").length, crossDepartment: crossDept, estimatedAnnualImpact: r(findings.reduce((s, f) => s.plus(D(f.impactAmount || 0)), D(0))), byType: Object.values(leakage).map((l) => ({ ...l, impact: r(l.impact) })).sort((a, b) => b.impact - a.impact) },
    savings: {
      estimated: { identified: r(pipeline.identified), approved: r(pipeline.approved), implemented: r(pipeline.implemented) },
      verified: { net: r(verified.net), annualizedRecurring: r(verified.annualized), oneTime: r(verified.oneTime), implementationCost: r(verified.cost), count: verifications.length },
      counts,
    },
    budgets: { total: budgets.length, over: budgets.filter((b) => b.utilizationPct !== null && b.utilizationPct > 100).length, atRisk: budgets.filter((b) => b.utilizationPct !== null && b.utilizationPct > 85 && b.utilizationPct <= 100).length, rows: budgets.slice(0, 8) },
    saas: { ...subs.totals, activeCount: subs.rows.filter((s) => s.status === "ACTIVE").length, unassignedSeats: subs.rows.filter((s) => s.status === "ACTIVE").reduce((a, s) => a + s.unassigned, 0), activityKnown: subs.rows.reduce((a, s) => a + s.activityKnown, 0) },
    invoicesNeedingReview: pendingInvoices,
    missingRates: subs.missingRates,
    hasData: txs.length > 0 || subs.rows.length > 0,
    asOf: now,
    recentWindowDays: Math.round((now - start) / DAY),
  };
}
