import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { requirePerm } from "@/lib/context";
import { D, round2 } from "@/lib/calc/money";
import { classify, EXAMPLE_QUESTIONS, INTENTS } from "@/lib/cost/assistant-intents";
import { FINDING_TYPES } from "@/lib/cost/detection";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { costScope } from "./common";
import { costOverview } from "./dashboard";
import { listSubscriptions, budgetsWithSpend } from "./spend";
import { rephraseWithLLM, aiStatus } from "./assistant-llm";

/**
 * Cost assistant. Every answer is computed from permission-scoped database
 * queries and carries links to the records it used. It never creates,
 * approves, pays or changes anything, and it does not rank or judge people.
 * An optional language model (off by default) may only reword the computed
 * answer; the figures and links always come from the database.
 */
const n = (x) => round2(D(x || 0)).toNumber();
const day = (x) => (x ? new Date(x).toISOString().slice(0, 10) : "");

function money(v, cur) {
  return `${cur} ${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function spendRows(ctx, period, extra = {}) {
  return prisma.spendTransaction.findMany({
    where: costScope(ctx, { deletedAt: null, date: { gte: period.from, lte: period.to }, ...extra }),
    select: { baseAmount: true, category: true, supplierId: true, supplier: { select: { name: true } }, department: { select: { name: true } } },
  });
}

function group(rows, keyFn) {
  const m = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!k) continue;
    m.set(k, (m.get(k) || D(0)).plus(D(r.baseAmount)));
  }
  return [...m.entries()].map(([name, v]) => ({ name, value: n(v) })).sort((a, b) => b.value - a.value);
}

const ANSWERS = {
  async HELP(ctx) {
    return { text: "I answer questions from your organization's cost records, with links to the records behind each answer. I cannot approve, pay, cancel or change anything.", items: EXAMPLE_QUESTIONS.map((q) => ({ label: q })) };
  },

  async UNKNOWN() {
    return { text: "I could not match that to a question I can answer from your records, so I will not guess. Try one of these:", items: EXAMPLE_QUESTIONS.slice(0, 6).map((q) => ({ label: q })) };
  },

  async ACTION_REFUSED(ctx, { reason }) {
    if (reason === "workforce")
      return { text: "I don't recommend reducing staff or judge individual employees. Workforce decisions need people, context and due process. I can show workforce costs by department or category if that helps.", caveats: ["Workforce cost figures describe spending, not anyone's performance or value."] };
    return { text: "I can't take actions. Payments, approvals, cancellations and deletions must be done by an authorized person in the relevant page, where they are checked and audited.", evidence: [{ label: "Supplier invoices", href: `/o/${ctx.org.slug}/cost/invoices` }, { label: "Savings opportunities", href: `/o/${ctx.org.slug}/cost/opportunities` }] };
  },

  async SPEND_TOTAL(ctx, { period }) {
    const rows = await spendRows(ctx, period);
    const total = rows.reduce((s, r) => s.plus(D(r.baseAmount)), D(0));
    const cur = ctx.org.baseCurrency;
    if (!rows.length) return { text: `No spend is recorded for ${period.label}.`, evidence: [{ label: "Spend ledger", href: `/o/${ctx.org.slug}/cost/spend` }] };
    const top = group(rows, (r) => r.category).slice(0, 3);
    return {
      text: `Recorded spend for ${period.label} (${day(period.from)} to ${day(period.to)}) is ${money(n(total), cur)} across ${rows.length} transactions.`,
      figures: [{ label: "Total spend", value: n(total), kind: "money" }, { label: "Transactions", value: rows.length, kind: "number" }],
      items: top.map((t) => ({ label: CATEGORY_LABELS[t.name] || t.name, value: money(t.value, cur) })),
      evidence: [{ label: "Spend ledger for this period", href: `/o/${ctx.org.slug}/cost/spend?from=${day(period.from)}&to=${day(period.to)}` }],
      caveats: ["Amounts are converted to the base currency at the stored rate of each transaction; original amounts are kept on each record."],
    };
  },

  async TOP_SUPPLIERS(ctx, { period }) {
    const rows = await spendRows(ctx, period, { supplierId: { not: null } });
    const g = group(rows, (r) => r.supplier?.name).slice(0, 10);
    if (!g.length) return { text: `No supplier spend is recorded for ${period.label}.` };
    const cur = ctx.org.baseCurrency;
    return {
      text: `Your largest suppliers by recorded spend for ${period.label}: ${g[0].name} leads with ${money(g[0].value, cur)}.`,
      items: g.map((s) => ({ label: s.name, value: money(s.value, cur) })),
      evidence: [{ label: "Suppliers", href: `/o/${ctx.org.slug}/cost/suppliers` }, { label: "Spend ledger", href: `/o/${ctx.org.slug}/cost/spend` }],
    };
  },

  async SPEND_BY_CATEGORY(ctx, { period }) {
    const rows = await spendRows(ctx, period);
    const g = group(rows, (r) => r.category);
    if (!g.length) return { text: `No spend is recorded for ${period.label}.` };
    const cur = ctx.org.baseCurrency;
    return { text: `Spend by category for ${period.label}.`, items: g.map((c) => ({ label: CATEGORY_LABELS[c.name] || c.name, value: money(c.value, cur) })), evidence: [{ label: "Cost overview", href: `/o/${ctx.org.slug}/cost` }] };
  },

  async SPEND_BY_DEPARTMENT(ctx, { period }) {
    const rows = await spendRows(ctx, period);
    const g = group(rows, (r) => r.department?.name || "Unassigned");
    if (!g.length) return { text: `No spend is recorded for ${period.label}.` };
    const cur = ctx.org.baseCurrency;
    return { text: `Spend by department for ${period.label}.`, items: g.map((c) => ({ label: c.name, value: money(c.value, cur) })), evidence: [{ label: "Cost overview", href: `/o/${ctx.org.slug}/cost` }] };
  },

  async SUPPLIER_SPEND(ctx, { supplier, period }) {
    const s = await prisma.supplier.findFirst({ where: { orgId: ctx.orgId, name: { equals: supplier, mode: "insensitive" }, deletedAt: null } });
    if (!s) return { text: `I could not find a supplier named "${supplier}".` };
    const rows = await spendRows(ctx, period, { supplierId: s.id });
    const total = rows.reduce((a, r) => a.plus(D(r.baseAmount)), D(0));
    const cur = ctx.org.baseCurrency;
    return {
      text: rows.length ? `Recorded spend with ${s.name} for ${period.label} is ${money(n(total), cur)} across ${rows.length} transactions.` : `No spend with ${s.name} is recorded for ${period.label}${ctx.perms.has("cost.view_all") ? "" : " in your department"}.`,
      figures: [{ label: `Spend with ${s.name}`, value: n(total), kind: "money" }],
      evidence: [{ label: `Spend with ${s.name}`, href: `/o/${ctx.org.slug}/cost/spend?supplierId=${s.id}&from=${day(period.from)}&to=${day(period.to)}` }, ...(ctx.perms.has("cost.view_all") ? [{ label: `${s.name} profile`, href: `/o/${ctx.org.slug}/cost/suppliers/${s.id}` }] : [])],
    };
  },

  async LEAKAGE(ctx, { types }) {
    const where = costScope(ctx, { status: "OPEN", ...(types?.length ? { type: { in: types } } : {}) });
    const rows = await prisma.costFinding.findMany({ where, orderBy: { impactAmount: { sort: "desc", nulls: "last" } }, take: 10 });
    const count = await prisma.costFinding.count({ where });
    const label = types?.length ? types.map((t) => FINDING_TYPES[t] || t).join(" / ").toLowerCase() : "leakage findings";
    if (!count) return { text: `There are no open ${label}. Detection runs nightly and when someone runs it from the Leakage page.`, evidence: [{ label: "Leakage", href: `/o/${ctx.org.slug}/cost/leakage` }] };
    const impact = rows.reduce((a, f) => a.plus(D(f.impactAmount || 0)), D(0));
    const cur = ctx.org.baseCurrency;
    return {
      text: `There ${count === 1 ? "is 1 open" : `are ${count} open`} ${label}. The largest ${rows.length} have an estimated annual impact of ${money(n(impact), cur)}.`,
      items: rows.map((f) => ({ label: f.title, value: f.impactAmount === null ? `${f.confidence.toLowerCase()} confidence` : `${money(n(f.impactAmount), cur)} est. · ${f.confidence.toLowerCase()} confidence` })),
      evidence: [{ label: "Leakage findings (with evidence for each)", href: `/o/${ctx.org.slug}/cost/leakage` }],
      caveats: ["Impact figures are estimates for review, not realized savings.", "A possible duplicate is not an accusation of fraud; check the evidence on each finding."],
    };
  },

  async LICENSES(ctx) {
    const subs = await listSubscriptions(ctx);
    const active = subs.rows.filter((s) => s.status === "ACTIVE");
    const unassigned = active.filter((s) => s.unassigned > 0);
    const leavers = active.filter((s) => s.leaverLicenses > 0);
    const withActivity = active.filter((s) => s.activityKnown > 0);
    const inactiveFindings = await prisma.costFinding.count({ where: costScope(ctx, { status: "OPEN", type: "INACTIVE_LICENSES" }) });
    const items = [
      ...unassigned.map((s) => ({ label: `${s.name}: ${s.unassigned} paid seat(s) not assigned`, href: `/o/${ctx.org.slug}/cost/saas/${s.id}` })),
      ...leavers.map((s) => ({ label: `${s.name}: ${s.leaverLicenses} license(s) held by former employees`, href: `/o/${ctx.org.slug}/cost/saas/${s.id}` })),
    ];
    return {
      text: `${unassigned.reduce((a, s) => a + s.unassigned, 0)} paid seat(s) are unassigned across ${unassigned.length} subscription(s); ${leavers.reduce((a, s) => a + s.leaverLicenses, 0)} license(s) are held by former employees. ${inactiveFindings} open finding(s) flag inactive licenses.`,
      items,
      evidence: [{ label: "SaaS subscriptions", href: `/o/${ctx.org.slug}/cost/saas` }],
      caveats: [withActivity.length ? `Activity is known for ${withActivity.length} subscription(s), from imported or integrated evidence only.` : "No license activity data has been imported, so I cannot tell whether assigned licenses are actually used."],
    };
  },

  async RENEWALS(ctx) {
    const subs = await listSubscriptions(ctx);
    const soon = subs.rows.filter((s) => s.status === "ACTIVE" && s.renewalDate && s.renewalDate >= new Date() && s.renewalDate - Date.now() <= 90 * 86400000).sort((a, b) => a.renewalDate - b.renewalDate);
    const cur = ctx.org.baseCurrency;
    if (!soon.length) return { text: "No active subscriptions renew in the next 90 days.", evidence: [{ label: "SaaS subscriptions", href: `/o/${ctx.org.slug}/cost/saas` }] };
    return {
      text: `${soon.length} subscription(s) renew in the next 90 days.`,
      items: soon.map((s) => ({ label: `${s.name} — renews ${day(s.renewalDate)}${s.autoRenew ? " (auto-renew)" : ""}`, value: s.monthlyBase === null ? "rate missing" : `${money(s.monthlyBase, cur)}/month`, href: `/o/${ctx.org.slug}/cost/saas/${s.id}` })),
      evidence: [{ label: "SaaS subscriptions", href: `/o/${ctx.org.slug}/cost/saas` }],
    };
  },

  async SAVINGS(ctx) {
    const o = await costOverview(ctx);
    const cur = o.currency;
    return {
      text: `Verified net savings are ${money(o.savings.verified.net, cur)} from ${o.savings.verified.count} independently verified result(s). Separately, the estimated pipeline is ${money(o.savings.estimated.identified + o.savings.estimated.approved + o.savings.estimated.implemented, cur)} per year; estimates are not savings until verified.`,
      figures: [
        { label: "Verified net savings (actual)", value: o.savings.verified.net, kind: "money" },
        { label: "Verified recurring, annualized", value: o.savings.verified.annualizedRecurring, kind: "money" },
        { label: "Verified one-time", value: o.savings.verified.oneTime, kind: "money" },
        { label: "Estimated: identified", value: o.savings.estimated.identified, kind: "money", estimate: true },
        { label: "Estimated: approved", value: o.savings.estimated.approved, kind: "money", estimate: true },
        { label: "Estimated: implemented, awaiting verification", value: o.savings.estimated.implemented, kind: "money", estimate: true },
      ],
      evidence: [{ label: "Verification register", href: `/o/${ctx.org.slug}/cost/verification` }, { label: "Savings opportunities", href: `/o/${ctx.org.slug}/cost/opportunities` }],
      caveats: ["Net = verified reduction minus implementation cost. Each cost is counted once; overlapping verifications on the same target are blocked."],
    };
  },

  async OPPORTUNITIES(ctx) {
    const rows = await prisma.savingsOpportunity.findMany({ where: costScope(ctx, { status: { in: ["NEW", "UNDER_REVIEW", "APPROVED", "IN_PROGRESS", "IMPLEMENTED"] } }), orderBy: { estimatedMonthlySavings: "desc" }, take: 10 });
    const cur = ctx.org.baseCurrency;
    if (!rows.length) return { text: "There are no open savings opportunities.", evidence: [{ label: "Savings opportunities", href: `/o/${ctx.org.slug}/cost/opportunities` }] };
    return {
      text: `${rows.length} open savings opportunit${rows.length === 1 ? "y" : "ies"} (largest estimates first).`,
      items: rows.map((o) => ({ label: `#${o.number} ${o.title} — ${o.status.replace("_", " ").toLowerCase()}`, value: `${money(n(o.estimatedMonthlySavings), cur)}/month est.`, href: `/o/${ctx.org.slug}/cost/opportunities/${o.id}` })),
      evidence: [{ label: "Savings opportunities", href: `/o/${ctx.org.slug}/cost/opportunities` }],
      caveats: ["These are estimates. Only verified results count as savings."],
    };
  },

  async BUDGETS(ctx) {
    const rows = (await budgetsWithSpend(ctx)).filter((b) => b.utilizationPct !== null && b.utilizationPct > 85).sort((a, b) => b.utilizationPct - a.utilizationPct);
    const cur = ctx.org.baseCurrency;
    if (!rows.length) return { text: "No budget is above 85% of its limit.", evidence: [{ label: "Budgets", href: `/o/${ctx.org.slug}/cost/budgets` }] };
    return {
      text: `${rows.filter((b) => b.utilizationPct > 100).length} budget(s) are over their limit and ${rows.filter((b) => b.utilizationPct <= 100).length} are above 85%.`,
      items: rows.map((b) => ({ label: `${b.name}${b.departmentName ? ` (${b.departmentName})` : ""}`, value: `${b.utilizationPct}% used · ${money(b.spent, cur)} of ${money(n(b.amount), cur)}` })),
      evidence: [{ label: "Budgets", href: `/o/${ctx.org.slug}/cost/budgets` }],
    };
  },

  async INVOICES_REVIEW(ctx) {
    const rows = await prisma.supplierInvoice.findMany({ where: costScope(ctx, { status: "DISCREPANCY" }), orderBy: { invoiceDate: "desc" }, take: 15, include: { supplier: { select: { name: true } } } });
    if (!rows.length) return { text: "No supplier invoices have unresolved matching issues.", evidence: [{ label: "Supplier invoices", href: `/o/${ctx.org.slug}/cost/invoices` }] };
    return {
      text: `${rows.length} supplier invoice(s) do not match their purchase order or goods receipt and need review before approval.`,
      items: rows.map((i) => ({ label: `${i.supplier?.name || "Supplier"} invoice ${i.invoiceNumber}`, value: `${i.currency} ${n(i.total)}`, href: `/o/${ctx.org.slug}/cost/invoices/${i.id}` })),
      evidence: [{ label: "Supplier invoices", href: `/o/${ctx.org.slug}/cost/invoices` }],
      caveats: ["A mismatch is a reason to check, not proof of wrongdoing."],
    };
  },
};

export async function askAssistant(ctx, { question }) {
  requirePerm(ctx, "cost.view");
  const q = String(question || "").trim();
  if (!q) throw new AppError("Ask a question.");
  const suppliers = await prisma.supplier.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, select: { name: true }, take: 2000 });
  const { intent, params } = classify(q, { supplierNames: suppliers.map((s) => s.name) });
  const base = await ANSWERS[intent](ctx, params);
  const answer = { intent, intentLabel: INTENTS[intent], figures: [], items: [], evidence: [], caveats: [], ...base, scope: ctx.perms.has("cost.view_all") ? "organization" : "department" };
  if (answer.scope === "department") answer.caveats.push("Answers cover your department only.");
  let provider = "built-in";
  if (!["HELP", "UNKNOWN", "ACTION_REFUSED"].includes(intent)) {
    const reworded = await rephraseWithLLM(q, answer);
    if (reworded) {
      answer.summary = reworded;
      provider = aiStatus().model;
    }
  }
  answer.provider = provider;
  await prisma.assistantMessage.create({ data: { orgId: ctx.orgId, userId: ctx.userId, question: q.slice(0, 1000), intent, answer, provider } });
  return answer;
}

export async function assistantHistory(ctx) {
  requirePerm(ctx, "cost.view");
  return prisma.assistantMessage.findMany({ where: { orgId: ctx.orgId, userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 10 });
}
