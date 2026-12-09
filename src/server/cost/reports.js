import { prisma } from "@/lib/db";
import { D, round2 } from "@/lib/calc/money";
import { costScope } from "./common";
import { spendWhere, budgetsWithSpend, listSubscriptions } from "./spend";
import { costOverview } from "./dashboard";

const d = (x) => (x ? new Date(x).toISOString().slice(0, 10) : "");
const n = (x) => (x === null || x === undefined ? null : round2(D(x)).toNumber());
const col = (key, label, type = "text") => ({ key, label, type });

/** Cost intelligence reports. All queries go through the cost data scope. */
export const COST_REPORTS = {
  "cost-spend": { title: "Spend Ledger Report", perm: "cost.view" },
  "cost-leakage": { title: "Cost Leakage Findings Report", perm: "cost.view" },
  "cost-savings": { title: "Savings Pipeline & Verified Savings Report", perm: "cost.view" },
  "cost-budgets": { title: "Cost Budget vs Actual Report", perm: "cost.view" },
  "cost-saas": { title: "SaaS Subscriptions & Licenses Report", perm: "cost.view" },
  "cost-executive": { title: "Cost Intelligence Executive Summary", perm: "cost.view" },
};

export const costBuilders = {
  async "cost-spend"(ctx, f) {
    const rows = await prisma.spendTransaction.findMany({ where: spendWhere(ctx, f), orderBy: { date: "desc" }, take: 20000, include: { supplier: { select: { name: true } }, department: { select: { name: true } } } });
    const cur = ctx.org.baseCurrency;
    return {
      columns: [col("date", "Date"), col("description", "Description"), col("supplier", "Supplier"), col("department", "Department"), col("category", "Category"), col("amount", "Original amount", "money"), col("currency", "Currency"), col("fxRate", "FX rate"), col("baseAmount", `Amount (${cur})`, "money"), col("source", "Source")],
      rows: rows.map((t) => ({ date: d(t.date), description: t.description, supplier: t.supplier?.name || "", department: t.department?.name || "", category: t.category, amount: n(t.amount), currency: t.currency, fxRate: String(t.fxRate), baseAmount: n(t.baseAmount), source: t.source })),
      summary: [{ label: "Transactions", value: rows.length }, { label: `Total (${cur})`, value: n(rows.reduce((s, t) => s.plus(D(t.baseAmount)), D(0))) }],
    };
  },
  async "cost-leakage"(ctx) {
    const rows = await prisma.costFinding.findMany({ where: costScope(ctx, { status: "OPEN" }), orderBy: { impactAmount: { sort: "desc", nulls: "last" } } });
    return {
      columns: [col("title", "Finding"), col("type", "Type"), col("departments", "Departments"), col("confidence", "Confidence"), col("impact", `Estimated annual impact (${ctx.org.baseCurrency})`, "money"), col("recommendation", "Recommendation"), col("detected", "Detected")],
      rows: rows.map((f) => ({ title: f.title, type: f.type, departments: f.departments.join(", "), confidence: f.confidence, impact: n(f.impactAmount), recommendation: f.recommendation, detected: d(f.detectedAt) })),
      summary: [{ label: "Open findings", value: rows.length }, { label: "Estimated annual impact", value: n(rows.reduce((s, f) => s.plus(D(f.impactAmount || 0)), D(0))) }],
      note: "Impact figures are estimates for review, not realized savings.",
    };
  },
  async "cost-savings"(ctx) {
    const opps = await prisma.savingsOpportunity.findMany({ where: costScope(ctx), orderBy: { number: "asc" }, include: { department: { select: { name: true } }, verifications: { where: { status: "VERIFIED" } } } });
    const rows = opps.map((o) => ({ number: `#${o.number}`, title: o.title, department: o.department?.name || "", status: o.status, estMonthly: n(o.estimatedMonthlySavings), estAnnual: n(D(o.estimatedMonthlySavings).times(12)), verifiedNet: n(o.verifications.reduce((s, v) => s.plus(D(v.netSavings)), D(0))), verifiedAnnualized: n(o.verifications.reduce((s, v) => s.plus(D(v.annualizedRecurring)), D(0))) }));
    return {
      columns: [col("number", "#"), col("title", "Opportunity"), col("department", "Department"), col("status", "Status"), col("estMonthly", "Estimated / month", "money"), col("estAnnual", "Estimated / year", "money"), col("verifiedNet", "Verified net savings", "money"), col("verifiedAnnualized", "Verified annualized recurring", "money")],
      rows,
      summary: [{ label: "Opportunities", value: rows.length }, { label: "Verified net savings", value: n(rows.reduce((s, r) => s + r.verifiedNet, 0)) }],
      note: "Estimated columns are projections. Only the 'Verified' columns are realized savings, measured and approved independently.",
    };
  },
  async "cost-budgets"(ctx) {
    const rows = await budgetsWithSpend(ctx);
    return {
      columns: [col("name", "Budget"), col("department", "Department"), col("period", "Period"), col("amount", "Budget", "money"), col("spent", "Actual", "money"), col("remaining", "Remaining", "money"), col("utilization", "Used %", "number")],
      rows: rows.map((b) => ({ name: b.name, department: b.departmentName || "All", period: `${d(b.periodStart)} → ${d(b.periodEnd)}`, amount: n(b.amount), spent: b.spent, remaining: b.remaining, utilization: b.utilizationPct })),
      summary: [{ label: "Budgets", value: rows.length }, { label: "Over budget", value: rows.filter((b) => b.utilizationPct > 100).length }],
    };
  },
  async "cost-saas"(ctx) {
    const { rows, totals } = await listSubscriptions(ctx);
    return {
      columns: [col("name", "Subscription"), col("vendor", "Vendor"), col("department", "Department"), col("status", "Status"), col("monthly", `Monthly (${ctx.org.baseCurrency})`, "money"), col("seats", "Seats", "number"), col("assigned", "Assigned", "number"), col("activity", "With activity data", "number"), col("renewal", "Renewal")],
      rows: rows.map((s) => ({ name: s.name, vendor: s.vendor, department: s.department?.name || "", status: s.status, monthly: s.monthlyBase, seats: s.seatsPurchased, assigned: s.assigned, activity: s.activityKnown, renewal: d(s.renewalDate) })),
      summary: [{ label: "Monthly SaaS cost", value: totals.monthly }, { label: "Seats", value: totals.seats }, { label: "Assigned", value: totals.assigned }],
      note: "License inactivity is only shown where activity data was imported or connected.",
    };
  },
  async "cost-executive"(ctx) {
    const o = await costOverview(ctx);
    return {
      columns: [col("metric", "Metric"), col("value", "Value")],
      rows: [
        { metric: `Total spend, last ${o.period.months} months (${o.currency})`, value: o.totalSpend },
        { metric: `Last full month (${o.lastFullMonth.month})`, value: o.lastFullMonth.value },
        { metric: "Change vs the month before (complete months)", value: o.monthChangePct === null ? "n/a" : `${o.monthChangePct}%` },
        { metric: "Open leakage findings", value: o.findings.open },
        { metric: "Estimated annual impact of findings (estimate)", value: o.findings.estimatedAnnualImpact },
        { metric: "Savings identified (estimate, annualized)", value: o.savings.estimated.identified },
        { metric: "Savings approved (estimate, annualized)", value: o.savings.estimated.approved },
        { metric: "Savings implemented (estimate, annualized)", value: o.savings.estimated.implemented },
        { metric: "VERIFIED net savings", value: o.savings.verified.net },
        { metric: "Verified annualized recurring savings", value: o.savings.verified.annualizedRecurring },
        { metric: "Budgets over limit", value: o.budgets.over },
        { metric: "Supplier invoices needing review", value: o.invoicesNeedingReview },
      ],
      summary: [],
      note: "Estimated and verified savings are reported separately and never added together.",
    };
  },
};
