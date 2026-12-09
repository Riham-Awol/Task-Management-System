import { D, round2 } from "../calc/money.js";
import { normalizeName, normalizeEmail } from "./normalize.js";

/**
 * Cost leakage detection engine — pure rules over plain data, all amounts in the
 * organization's base currency. Every finding carries:
 *   type, fingerprint (stable id for idempotent re-runs), title, description,
 *   departments (names), departmentId (primary, for data scope), evidence
 *   { records:[{kind,id,label}], figures:{…}, calculation }, impactAmount
 *   (estimated ANNUAL impact or null when not a saving), confidence, recommendation.
 *
 * Findings are leads for human review. They are never labelled fraud, and rules
 * that need evidence (e.g. license activity) stay silent when the evidence is missing.
 */

const DAY = 86400000;
const r2 = (x) => round2(D(x)).toNumber();
const days = (a, b) => Math.abs(new Date(a) - new Date(b)) / DAY;
const uniq = (xs) => [...new Set(xs.filter(Boolean))];
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const fmtD = (d) => new Date(d).toISOString().slice(0, 10);

export const FINDING_TYPES = {
  DUPLICATE_INVOICE: "Duplicate supplier invoice",
  POSSIBLE_DUPLICATE_INVOICE: "Possible duplicate invoice",
  DUPLICATE_PAYMENT: "Possible duplicate payment",
  PRICE_INCREASE: "Supplier price increase",
  PRICE_VARIANCE: "Same item, different prices",
  INVOICE_DISCREPANCY: "Invoice does not match PO / receipt",
  UNASSIGNED_SEATS: "Paid but unassigned licenses",
  INACTIVE_LICENSES: "Inactive licenses",
  LEAVER_LICENSES: "Licenses held by former employees",
  DUPLICATE_SUBSCRIPTION: "Duplicate subscriptions",
  OVERLAPPING_TOOLS: "Overlapping tools across departments",
  RENEWAL_DUE: "Subscription renewal approaching",
  UNUSUAL_AMOUNT: "Unusual transaction amount",
  BUDGET_OVERRUN: "Budget overrun",
  BUDGET_FORECAST_OVERRUN: "Budget forecast to overrun",
  DUPLICATE_SUPPLIER: "Duplicate supplier records",
  BRANCH_UTILITY_OUTLIER: "Branch utility cost outlier",
  UNTRACKED_RECURRING: "Recurring charge not in subscription inventory",
  SPEND_INCREASE: "Unexpected spending increase",
};

// ───────── invoices & payments ─────────

/** invoices: [{ id, supplierId, supplierName, invoiceNumber, normalizedNumber, invoiceDate, baseTotal, status, departmentId, departmentName }] */
export function duplicateInvoices(invoices) {
  const live = invoices.filter((i) => i.status !== "REJECTED");
  const out = [];
  const paired = new Set();
  const byNumber = groupBy(live, (i) => `${i.supplierId}|${i.normalizedNumber}`);
  for (const group of Object.values(byNumber)) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => new Date(a.invoiceDate) - new Date(b.invoiceDate));
    sorted.forEach((i) => paired.add(i.id));
    const extra = sorted.slice(1).reduce((s, i) => s.plus(D(i.baseTotal)), D(0));
    out.push({
      type: "DUPLICATE_INVOICE",
      fingerprint: `DUPLICATE_INVOICE:${sorted.map((i) => i.id).sort().join(",")}`,
      title: `Invoice ${sorted[0].invoiceNumber} from ${sorted[0].supplierName} recorded ${sorted.length} times`,
      description: `${sorted.length} invoices from the same supplier share the invoice number "${sorted[0].normalizedNumber}" after normalization.`,
      departments: uniq(sorted.map((i) => i.departmentName).concat("Finance")),
      departmentId: sorted[0].departmentId || null,
      evidence: { records: sorted.map((i) => ({ kind: "SupplierInvoice", id: i.id, label: `${i.invoiceNumber} · ${fmtD(i.invoiceDate)} · ${r2(i.baseTotal)}` })), figures: { copies: sorted.length, amountAtRisk: r2(extra) }, calculation: "Amount at risk = totals of every copy after the first." },
      impactAmount: r2(extra),
      confidence: "HIGH",
      recommendation: "Confirm with the supplier which invoice is valid, then reject the duplicates before payment (or request a credit note if already paid).",
    });
  }
  // Same supplier + same total within 7 days, different numbers
  const bySupplier = groupBy(live, (i) => i.supplierId);
  for (const group of Object.values(bySupplier)) {
    const s = [...group].sort((a, b) => new Date(a.invoiceDate) - new Date(b.invoiceDate));
    for (let a = 0; a < s.length; a++) {
      for (let b = a + 1; b < s.length; b++) {
        if (days(s[a].invoiceDate, s[b].invoiceDate) > 7) break;
        if (paired.has(s[a].id) && paired.has(s[b].id)) continue;
        if (!D(s[a].baseTotal).equals(D(s[b].baseTotal)) || D(s[a].baseTotal).lte(0)) continue;
        out.push({
          type: "POSSIBLE_DUPLICATE_INVOICE",
          fingerprint: `POSSIBLE_DUPLICATE_INVOICE:${[s[a].id, s[b].id].sort().join(",")}`,
          title: `Two ${s[a].supplierName} invoices for the same amount within ${Math.round(days(s[a].invoiceDate, s[b].invoiceDate))} days`,
          description: `Invoices ${s[a].invoiceNumber} and ${s[b].invoiceNumber} have identical totals (${r2(s[a].baseTotal)}) but different numbers. This can be legitimate (e.g. two identical orders).`,
          departments: uniq([s[a].departmentName, s[b].departmentName, "Finance"]),
          departmentId: s[a].departmentId || null,
          evidence: { records: [s[a], s[b]].map((i) => ({ kind: "SupplierInvoice", id: i.id, label: `${i.invoiceNumber} · ${fmtD(i.invoiceDate)} · ${r2(i.baseTotal)}` })), figures: { amount: r2(s[a].baseTotal) }, calculation: "Same supplier, same total, issued ≤ 7 days apart." },
          impactAmount: r2(s[b].baseTotal),
          confidence: "MEDIUM",
          recommendation: "Check both against purchase orders and receipts before paying the second one.",
        });
      }
    }
  }
  return out;
}

/** txs: [{ id, date, supplierId, supplierName, description, baseAmount, departmentId, departmentName }] */
export function duplicatePayments(txs) {
  const out = [];
  const key = (t) => `${t.supplierId || normalizeName(t.description)}|${D(t.baseAmount).toFixed(2)}`;
  for (const group of Object.values(groupBy(txs, key))) {
    const s = [...group].sort((a, b) => new Date(a.date) - new Date(b.date));
    for (let i = 1; i < s.length; i++) {
      if (days(s[i - 1].date, s[i].date) > 3 || D(s[i].baseAmount).lte(0)) continue;
      const pair = [s[i - 1], s[i]];
      out.push({
        type: "DUPLICATE_PAYMENT",
        fingerprint: `DUPLICATE_PAYMENT:${pair.map((t) => t.id).sort().join(",")}`,
        title: `Repeated ${r2(s[i].baseAmount)} payment to ${s[i].supplierName || s[i].description}`,
        description: `Two payments of the same amount to the same payee ${Math.round(days(pair[0].date, pair[1].date))} day(s) apart.`,
        departments: uniq(pair.map((t) => t.departmentName).concat("Finance")),
        departmentId: s[i].departmentId || null,
        evidence: { records: pair.map((t) => ({ kind: "SpendTransaction", id: t.id, label: `${fmtD(t.date)} · ${t.description} · ${r2(t.baseAmount)}` })), figures: { amount: r2(s[i].baseAmount) }, calculation: "Same payee and amount within 3 days." },
        impactAmount: r2(s[i].baseAmount),
        confidence: "MEDIUM",
        recommendation: "Compare with the supplier statement; request a refund or credit if the second payment was not owed.",
      });
    }
  }
  return out;
}

// ───────── procurement prices ─────────

/** lines: [{ id, kind, supplierId, supplierName, itemKey, description, baseUnitPrice, quantity, date, departmentId, departmentName }] */
export function priceIncreases(lines, { thresholdPct = 10, now = new Date() } = {}) {
  const out = [];
  for (const group of Object.values(groupBy(lines, (l) => `${l.supplierId}|${l.itemKey}`))) {
    if (group.length < 2) continue;
    const s = [...group].sort((a, b) => new Date(a.date) - new Date(b.date));
    const last = s[s.length - 1];
    const prev = [...s].reverse().find((l) => new Date(l.date) < new Date(last.date) && !D(l.baseUnitPrice).equals(D(last.baseUnitPrice))) || s[s.length - 2];
    const from = D(prev.baseUnitPrice), to = D(last.baseUnitPrice);
    if (from.lte(0) || to.lte(from)) continue;
    const pct = to.minus(from).div(from).times(100);
    if (pct.lt(thresholdPct)) continue;
    const yearQty = s.filter((l) => days(l.date, now) <= 365).reduce((acc, l) => acc.plus(D(l.quantity)), D(0));
    const impact = to.minus(from).times(yearQty);
    out.push({
      type: "PRICE_INCREASE",
      fingerprint: `PRICE_INCREASE:${last.supplierId}:${last.itemKey}:${r2(to)}`,
      title: `${last.supplierName} raised "${last.description}" by ${r2(pct)}%`,
      description: `Unit price went from ${r2(from)} (${fmtD(prev.date)}) to ${r2(to)} (${fmtD(last.date)}).`,
      departments: uniq([last.departmentName, "Procurement"]),
      departmentId: last.departmentId || null,
      evidence: { records: [prev, last].map((l) => ({ kind: l.kind, id: l.id, label: `${fmtD(l.date)} · ${r2(l.baseUnitPrice)} × ${D(l.quantity).toString()}` })), figures: { oldPrice: r2(from), newPrice: r2(to), increasePct: r2(pct), quantityLast12Months: Number(yearQty) }, calculation: "Impact = (new price − old price) × quantity bought in the last 12 months.", target: { type: "Supplier", id: last.supplierId } },
      impactAmount: r2(impact),
      confidence: "MEDIUM",
      recommendation: "Ask the supplier to justify the increase against the contract, renegotiate, or request quotes from alternative suppliers.",
    });
  }
  return out;
}

export function priceVariance(lines, { minGapPct = 5, now = new Date() } = {}) {
  const out = [];
  for (const [key, group] of Object.entries(groupBy(lines, (l) => l.itemKey))) {
    const bySupplier = groupBy(group, (l) => l.supplierId);
    if (Object.keys(bySupplier).length < 2) continue;
    const latest = Object.values(bySupplier).map((g) => [...g].sort((a, b) => new Date(b.date) - new Date(a.date))[0]);
    const min = latest.reduce((m, l) => (D(l.baseUnitPrice).lt(D(m.baseUnitPrice)) ? l : m));
    let impact = D(0);
    const costlier = [];
    for (const l of latest) {
      if (l === min || D(l.baseUnitPrice).lte(D(min.baseUnitPrice).times(1 + minGapPct / 100))) continue;
      const qty = bySupplier[l.supplierId].filter((x) => days(x.date, now) <= 365).reduce((s, x) => s.plus(D(x.quantity)), D(0));
      impact = impact.plus(D(l.baseUnitPrice).minus(D(min.baseUnitPrice)).times(qty));
      costlier.push(l);
    }
    if (!costlier.length || impact.lte(0)) continue;
    out.push({
      type: "PRICE_VARIANCE",
      fingerprint: `PRICE_VARIANCE:${key}`,
      title: `"${min.description}" bought from ${latest.length} suppliers at different prices`,
      description: `Cheapest recent price is ${r2(min.baseUnitPrice)} from ${min.supplierName}; ${costlier.map((l) => `${l.supplierName} charges ${r2(l.baseUnitPrice)}`).join(", ")}. Verify the items are truly equivalent before switching.`,
      departments: uniq(latest.map((l) => l.departmentName).concat("Procurement")),
      departmentId: costlier[0].departmentId || null,
      evidence: { records: latest.map((l) => ({ kind: l.kind, id: l.id, label: `${l.supplierName} · ${fmtD(l.date)} · ${r2(l.baseUnitPrice)}` })), figures: { lowestPrice: r2(min.baseUnitPrice) }, calculation: "Impact = Σ (supplier price − lowest price) × quantity bought from that supplier in the last 12 months." },
      impactAmount: r2(impact),
      confidence: "MEDIUM",
      recommendation: `Consolidate purchasing of this item with the lowest-cost qualified supplier or use their price to renegotiate.`,
    });
  }
  return out;
}

/** matches: [{ invoice:{id, invoiceNumber, supplierName, departmentId, departmentName, rate}, result:{status, issues, potentialOverbilling} }] */
export function invoiceDiscrepancies(matches) {
  return matches
    .filter((m) => m.result.status === "DISCREPANCY" && m.result.issues.some((i) => i.code !== "NO_PO"))
    .map(({ invoice: inv, result }) => ({
      type: "INVOICE_DISCREPANCY",
      fingerprint: `INVOICE_DISCREPANCY:${inv.id}:${result.issues.map((i) => i.code).sort().join(",")}`,
      title: `Invoice ${inv.invoiceNumber} from ${inv.supplierName} needs review`,
      description: result.issues.map((i) => i.message).join(" "),
      departments: uniq([inv.departmentName, "Procurement", "Finance"]),
      departmentId: inv.departmentId || null,
      evidence: { records: [{ kind: "SupplierInvoice", id: inv.id, label: inv.invoiceNumber }], figures: { issues: result.issues.length, potentialOverbilling: r2(D(result.potentialOverbilling).times(D(inv.rate || 1))) }, calculation: "Three-way match of purchase order, goods receipt and invoice (1% price tolerance)." },
      impactAmount: r2(D(result.potentialOverbilling).times(D(inv.rate || 1))) || null,
      confidence: "HIGH",
      recommendation: "Hold payment and ask the supplier for a corrected invoice or credit note for the difference.",
    }));
}

// ───────── SaaS & licenses ─────────

/**
 * subs: [{ id, name, vendor, functionTag, departmentId, departmentName, monthlyBaseCost, seatsPurchased, status, renewalDate, autoRenew,
 *          licenses:[{ id, assigneeEmail, lastActiveAt, activitySource, removedAt }] }]
 */
export function licenseFindings(subs, employees = [], { inactiveDays = 60, now = new Date() } = {}) {
  const out = [];
  const leavers = new Map(employees.filter((e) => e.status === "TERMINATED").map((e) => [normalizeEmail(e.email), e]));
  for (const s of subs.filter((x) => x.status === "ACTIVE")) {
    const active = s.licenses.filter((l) => !l.removedAt);
    const perSeat = s.seatsPurchased > 0 ? D(s.monthlyBaseCost).div(s.seatsPurchased) : null;
    const seatImpact = (n) => (perSeat ? r2(perSeat.times(n).times(12)) : null);

    const unassigned = s.seatsPurchased - active.length;
    if (perSeat && unassigned > 0) {
      out.push({
        type: "UNASSIGNED_SEATS",
        fingerprint: `UNASSIGNED_SEATS:${s.id}:${unassigned}`,
        title: `${unassigned} of ${s.seatsPurchased} ${s.name} seats are not assigned`,
        description: `${active.length} seats are assigned to people; ${unassigned} are paid for but unassigned.`,
        departments: uniq([s.departmentName, "IT"]),
        departmentId: s.departmentId || null,
        evidence: { records: [{ kind: "Subscription", id: s.id, label: s.name }], figures: { seatsPurchased: s.seatsPurchased, assigned: active.length, monthlyCostPerSeat: r2(perSeat) }, calculation: "Annual impact = unassigned seats × cost per seat × 12.", target: { type: "Subscription", id: s.id } },
        impactAmount: seatImpact(unassigned),
        confidence: "HIGH",
        recommendation: "Reduce the seat count at the next billing change or renewal.",
      });
    }

    // Inactivity only when real activity evidence exists
    const withEvidence = active.filter((l) => l.activitySource !== "NONE");
    const inactive = withEvidence.filter((l) => !l.lastActiveAt || days(l.lastActiveAt, now) > inactiveDays);
    if (perSeat && inactive.length) {
      out.push({
        type: "INACTIVE_LICENSES",
        fingerprint: `INACTIVE_LICENSES:${s.id}:${inactive.map((l) => l.id).sort().join(",")}`,
        title: `${inactive.length} ${s.name} license(s) unused for ${inactiveDays}+ days`,
        description: `Based on ${withEvidence[0].activitySource === "INTEGRATION" ? "integration" : "imported"} activity data for ${withEvidence.length} of ${active.length} assigned licenses.`,
        departments: uniq([s.departmentName, "IT"]),
        departmentId: s.departmentId || null,
        evidence: { records: inactive.map((l) => ({ kind: "SubscriptionLicense", id: l.id, label: `${l.assigneeEmail} · last active ${l.lastActiveAt ? fmtD(l.lastActiveAt) : "never"}` })), figures: { inactive: inactive.length, withActivityData: withEvidence.length }, calculation: "Annual impact = inactive licenses × cost per seat × 12.", target: { type: "Subscription", id: s.id } },
        impactAmount: seatImpact(inactive.length),
        confidence: "MEDIUM",
        recommendation: "Confirm with the users' managers, then remove or downgrade the licenses.",
      });
    }

    // Cross-department: IT × HR
    const leaverSeats = active.filter((l) => leavers.has(normalizeEmail(l.assigneeEmail)));
    if (leaverSeats.length) {
      const depts = leaverSeats.map((l) => leavers.get(normalizeEmail(l.assigneeEmail)).departmentName);
      out.push({
        type: "LEAVER_LICENSES",
        fingerprint: `LEAVER_LICENSES:${s.id}:${leaverSeats.map((l) => l.id).sort().join(",")}`,
        title: `${leaverSeats.length} ${s.name} license(s) still assigned to former employees`,
        description: `These people are marked as terminated in the workforce register but still hold a license.`,
        departments: uniq(["IT", "HR", s.departmentName, ...depts]),
        departmentId: s.departmentId || null,
        evidence: {
          records: leaverSeats.map((l) => {
            const e = leavers.get(normalizeEmail(l.assigneeEmail));
            return { kind: "SubscriptionLicense", id: l.id, label: `${l.assigneeEmail} · left ${e.terminatedAt ? fmtD(e.terminatedAt) : "(date not recorded)"}` };
          }),
          figures: { seats: leaverSeats.length },
          calculation: "Matched license e-mail to a TERMINATED employee record. Annual impact = seats × cost per seat × 12.",
          target: { type: "Subscription", id: s.id },
        },
        impactAmount: seatImpact(leaverSeats.length),
        confidence: "HIGH",
        recommendation: "Revoke access (also a security risk) and reduce the seat count.",
      });
    }

    if (s.renewalDate && s.autoRenew) {
      const until = (new Date(s.renewalDate) - now) / DAY;
      if (until >= 0 && until <= 30) {
        out.push({
          type: "RENEWAL_DUE",
          fingerprint: `RENEWAL_DUE:${s.id}:${fmtD(s.renewalDate)}`,
          title: `${s.name} auto-renews in ${Math.ceil(until)} day(s)`,
          description: `Renewal on ${fmtD(s.renewalDate)} commits about ${r2(D(s.monthlyBaseCost).times(12))} per year. Review usage and plan before it renews.`,
          departments: uniq([s.departmentName, "IT", "Finance"]),
          departmentId: s.departmentId || null,
          evidence: { records: [{ kind: "Subscription", id: s.id, label: s.name }], figures: { annualCommitment: r2(D(s.monthlyBaseCost).times(12)) }, calculation: "Renewal date within 30 days with auto-renew on.", target: { type: "Subscription", id: s.id } },
          impactAmount: null,
          confidence: "HIGH",
          recommendation: "Check seat usage, downgrade unneeded tiers or renegotiate before the renewal date.",
        });
      }
    }
  }
  return out;
}

export function subscriptionOverlaps(subs) {
  const out = [];
  const active = subs.filter((s) => s.status === "ACTIVE");
  for (const group of Object.values(groupBy(active, (s) => normalizeName(`${s.vendor} ${s.name}`)))) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => D(b.monthlyBaseCost).comparedTo(D(a.monthlyBaseCost)));
    const impact = sorted.slice(1).reduce((s, x) => s.plus(D(x.monthlyBaseCost).times(12)), D(0));
    out.push({
      type: "DUPLICATE_SUBSCRIPTION",
      fingerprint: `DUPLICATE_SUBSCRIPTION:${sorted.map((s) => s.id).sort().join(",")}`,
      title: `${sorted[0].name} is paid for ${sorted.length} times`,
      description: `Separate subscriptions for the same product are held by: ${uniq(sorted.map((s) => s.departmentName || "Unassigned")).join(", ")}.`,
      departments: uniq(sorted.map((s) => s.departmentName).concat("IT")),
      departmentId: sorted[1].departmentId || null,
      evidence: { records: sorted.map((s) => ({ kind: "Subscription", id: s.id, label: `${s.name} · ${s.departmentName || "—"} · ${r2(s.monthlyBaseCost)}/mo` })), figures: { subscriptions: sorted.length }, calculation: "Estimate = annual cost of every copy except the largest (assumes seats can move into one plan; volume pricing may lower it further)." },
      impactAmount: r2(impact),
      confidence: "MEDIUM",
      recommendation: "Consolidate into one company-wide plan; negotiate volume pricing.",
    });
  }
  const tagged = active.filter((s) => s.functionTag);
  for (const [tag, group] of Object.entries(groupBy(tagged, (s) => s.functionTag.toLowerCase()))) {
    const vendors = uniq(group.map((s) => normalizeName(s.vendor)));
    if (vendors.length < 2) continue;
    const sorted = [...group].sort((a, b) => D(b.monthlyBaseCost).comparedTo(D(a.monthlyBaseCost)));
    const impact = sorted.slice(1).reduce((s, x) => s.plus(D(x.monthlyBaseCost).times(12)), D(0));
    out.push({
      type: "OVERLAPPING_TOOLS",
      fingerprint: `OVERLAPPING_TOOLS:${tag}:${sorted.map((s) => s.id).sort().join(",")}`,
      title: `${vendors.length} different tools used for ${tag}`,
      description: `${sorted.map((s) => `${s.name} (${s.departmentName || "—"})`).join(", ")} serve the same purpose.`,
      departments: uniq(sorted.map((s) => s.departmentName).concat("IT")),
      departmentId: sorted[1].departmentId || null,
      evidence: { records: sorted.map((s) => ({ kind: "Subscription", id: s.id, label: `${s.name} · ${r2(s.monthlyBaseCost)}/mo` })), figures: { tools: sorted.length }, calculation: "Upper-bound estimate = annual cost of all but the most expensive tool. Migration effort is not included." },
      impactAmount: r2(impact),
      confidence: "LOW",
      recommendation: "Review with the departments whether one tool can serve everyone.",
    });
  }
  return out;
}

// ───────── spend patterns ─────────

/** Transactions far above that payee's usual amount (needs ≥ 6 prior payments). */
export function unusualAmounts(txs, { factor = 3, lookbackDays = 90, now = new Date() } = {}) {
  const out = [];
  for (const group of Object.values(groupBy(txs.filter((t) => t.supplierId), (t) => t.supplierId))) {
    const s = [...group].sort((a, b) => new Date(a.date) - new Date(b.date));
    for (let i = 6; i < s.length; i++) {
      const t = s[i];
      if (days(t.date, now) > lookbackDays || t.isOneTime) continue;
      const med = median(s.slice(Math.max(0, i - 12), i).map((x) => Number(x.baseAmount)));
      if (!med || Number(t.baseAmount) < med * factor) continue;
      out.push({
        type: "UNUSUAL_AMOUNT",
        fingerprint: `UNUSUAL_AMOUNT:${t.id}`,
        title: `${t.supplierName}: ${r2(t.baseAmount)} is ${r2(Number(t.baseAmount) / med)}× the usual amount`,
        description: `Typical payment to this payee is about ${r2(med)} (median of the previous ${Math.min(12, i)} payments).`,
        departments: uniq([t.departmentName, "Finance"]),
        departmentId: t.departmentId || null,
        evidence: { records: [{ kind: "SpendTransaction", id: t.id, label: `${fmtD(t.date)} · ${t.description} · ${r2(t.baseAmount)}` }], figures: { amount: r2(t.baseAmount), median: r2(med) }, calculation: `Flagged when amount ≥ ${factor} × median of up to 12 prior payments to the same payee.` },
        impactAmount: null,
        confidence: "LOW",
        recommendation: "Check the supporting invoice. If it was a planned one-time purchase, mark the transaction as one-time.",
      });
    }
  }
  return out;
}

/** Same payee charged ~monthly (≥3 times, 25–35 days apart, amounts within 10%) without a subscription record. */
export function untrackedRecurring(txs, subs, { now = new Date() } = {}) {
  const tracked = new Set(subs.map((s) => s.supplierId).filter(Boolean));
  const out = [];
  for (const group of Object.values(groupBy(txs.filter((t) => t.supplierId && !tracked.has(t.supplierId) && ["SOFTWARE", "CLOUD", "HOSTING"].includes(t.category)), (t) => t.supplierId))) {
    const s = [...group].filter((t) => days(t.date, now) <= 120).sort((a, b) => new Date(a.date) - new Date(b.date));
    if (s.length < 3) continue;
    const gaps = s.slice(1).map((t, i) => days(t.date, s[i].date));
    const amounts = s.map((t) => Number(t.baseAmount));
    const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    if (!gaps.every((g) => g >= 25 && g <= 35) || !amounts.every((a) => Math.abs(a - avg) <= avg * 0.1)) continue;
    out.push({
      type: "UNTRACKED_RECURRING",
      fingerprint: `UNTRACKED_RECURRING:${s[0].supplierId}`,
      title: `Monthly charge from ${s[0].supplierName} is not in the subscription inventory`,
      description: `${s.length} charges of about ${r2(avg)} roughly every month. Untracked subscriptions are easy to forget to cancel.`,
      departments: uniq(s.map((t) => t.departmentName).concat("IT")),
      departmentId: s[0].departmentId || null,
      evidence: { records: s.map((t) => ({ kind: "SpendTransaction", id: t.id, label: `${fmtD(t.date)} · ${r2(t.baseAmount)}` })), figures: { averageMonthly: r2(avg), annualRunRate: r2(avg * 12) }, calculation: "≥ 3 charges in 120 days, 25–35 days apart, amounts within ±10%.", target: { type: "Supplier", id: s[0].supplierId } },
      impactAmount: null,
      confidence: "MEDIUM",
      recommendation: "Add it to the subscription inventory with an owner, or cancel it if nobody uses it.",
    });
  }
  return out;
}

/** Department × category spend: last 3 months vs the previous 3 months. */
export function spendIncreases(txs, { thresholdPct = 25, minIncrease = 500, now = new Date() } = {}) {
  const out = [];
  const cut1 = new Date(now.getTime() - 91 * DAY), cut2 = new Date(now.getTime() - 182 * DAY);
  for (const group of Object.values(groupBy(txs.filter((t) => !t.isOneTime), (t) => `${t.departmentId || "-"}|${t.category}`))) {
    const recent = group.filter((t) => new Date(t.date) > cut1 && new Date(t.date) <= now);
    const prior = group.filter((t) => new Date(t.date) > cut2 && new Date(t.date) <= cut1);
    const a = prior.reduce((s, t) => s.plus(D(t.baseAmount)), D(0));
    const b = recent.reduce((s, t) => s.plus(D(t.baseAmount)), D(0));
    if (a.lte(0) || prior.length < 2) continue;
    const pct = b.minus(a).div(a).times(100);
    if (pct.lt(thresholdPct) || b.minus(a).lt(minIncrease)) continue;
    const t0 = group[0];
    const cat = String(t0.category).toLowerCase().replace(/_/g, " ");
    const workforce = ["OVERTIME", "CONTRACTOR", "PAYROLL", "BENEFITS"].includes(t0.category);
    out.push({
      type: "SPEND_INCREASE",
      fingerprint: `SPEND_INCREASE:${t0.departmentId || "-"}:${t0.category}:${fmtD(now).slice(0, 7)}`,
      title: `${t0.departmentName || "Unassigned"} ${cat} spend up ${r2(pct)}%`,
      description: `${r2(b)} in the last 3 months vs ${r2(a)} in the 3 months before.`,
      departments: uniq([t0.departmentName, "Finance"]),
      departmentId: t0.departmentId || null,
      evidence: { records: recent.slice(0, 8).map((t) => ({ kind: "SpendTransaction", id: t.id, label: `${fmtD(t.date)} · ${t.description} · ${r2(t.baseAmount)}` })), figures: { previous3Months: r2(a), last3Months: r2(b), increasePct: r2(pct) }, calculation: "Compares the sum of non-one-time spend in two consecutive 91-day windows.", target: { type: "Category", id: t0.category } },
      impactAmount: r2(b.minus(a).times(4)),
      confidence: "LOW",
      recommendation: workforce
        ? "Review scheduling, workload and staffing levels with the department manager. This is a cost signal only, not a judgement about any individual."
        : "Ask the department manager to explain the increase; check for price changes, new vendors or volume growth.",
    });
  }
  return out;
}

/** budgets: [{ id, name, departmentId, departmentName, periodStart, periodEnd, amount, spent }] */
export function budgetFindings(budgets, { now = new Date() } = {}) {
  const out = [];
  for (const b of budgets) {
    const amount = D(b.amount), spent = D(b.spent);
    if (amount.lte(0)) continue;
    const util = spent.div(amount).times(100);
    if (spent.gt(amount)) {
      out.push({
        type: "BUDGET_OVERRUN",
        fingerprint: `BUDGET_OVERRUN:${b.id}`,
        title: `${b.name} is over budget (${r2(util)}%)`,
        description: `${r2(spent)} spent against a budget of ${r2(amount)}.`,
        departments: uniq([b.departmentName, "Finance"]),
        departmentId: b.departmentId || null,
        evidence: { records: [{ kind: "CostBudget", id: b.id, label: b.name }], figures: { budget: r2(amount), spent: r2(spent), utilizationPct: r2(util) }, calculation: "Spent = non-deleted ledger spend in the budget's period and scope." },
        impactAmount: null,
        confidence: "HIGH",
        recommendation: "Freeze discretionary spend in this scope and agree a recovery plan or formal budget change.",
      });
      continue;
    }
    const start = new Date(b.periodStart), end = new Date(b.periodEnd);
    const total = (end - start) / DAY + 1, elapsed = (now - start) / DAY + 1;
    if (now < start || now > end || elapsed < 14) continue;
    const forecast = spent.div(elapsed).times(total);
    if (forecast.gt(amount.times(1.1))) {
      out.push({
        type: "BUDGET_FORECAST_OVERRUN",
        fingerprint: `BUDGET_FORECAST_OVERRUN:${b.id}:${fmtD(now).slice(0, 7)}`,
        title: `${b.name} is on track to exceed its budget`,
        description: `At the current run-rate it will reach ${r2(forecast)} by ${fmtD(end)} (budget ${r2(amount)}).`,
        departments: uniq([b.departmentName, "Finance"]),
        departmentId: b.departmentId || null,
        evidence: { records: [{ kind: "CostBudget", id: b.id, label: b.name }], figures: { budget: r2(amount), spent: r2(spent), forecast: r2(forecast) }, calculation: "Forecast = spent ÷ days elapsed × days in period (linear run-rate)." },
        impactAmount: null,
        confidence: "MEDIUM",
        recommendation: "Review upcoming commitments in this scope now, while there is still time to adjust.",
      });
    }
  }
  return out;
}

/** suppliers: [{ id, name, normalizedName, taxId }] */
export function duplicateSuppliers(suppliers) {
  const out = [];
  const seen = new Set();
  const emit = (group, by) => {
    const fp = `DUPLICATE_SUPPLIER:${group.map((s) => s.id).sort().join(",")}`;
    if (seen.has(fp)) return;
    seen.add(fp);
    out.push({
      type: "DUPLICATE_SUPPLIER",
      fingerprint: fp,
      title: `${group.length} supplier records look like the same company`,
      description: `${group.map((s) => `"${s.name}"`).join(", ")} share the same ${by}. Duplicate supplier records hide total spend and weaken negotiating power.`,
      departments: ["Procurement", "Finance"],
      departmentId: null,
      evidence: { records: group.map((s) => ({ kind: "Supplier", id: s.id, label: s.name })), figures: { records: group.length }, calculation: `Matched on ${by}.` },
      impactAmount: null,
      confidence: by === "tax ID" ? "HIGH" : "MEDIUM",
      recommendation: "Merge the records and consolidate spend for volume negotiation.",
    });
  };
  for (const g of Object.values(groupBy(suppliers.filter((s) => s.taxId), (s) => s.taxId.replace(/\W/g, "").toUpperCase()))) if (g.length > 1) emit(g, "tax ID");
  for (const g of Object.values(groupBy(suppliers, (s) => s.normalizedName))) if (g.length > 1) emit(g, "normalized name");
  return out;
}

/** branches: [{ id, name, areaSqm, utilitySpend }] (utilitySpend over `months`) */
export function branchUtilityOutliers(branches, { months = 3, factor = 1.3 } = {}) {
  const rows = branches.filter((b) => Number(b.areaSqm) > 0 && Number(b.utilitySpend) > 0).map((b) => ({ ...b, perSqm: Number(b.utilitySpend) / months / Number(b.areaSqm) }));
  if (rows.length < 3) return [];
  const med = median(rows.map((r) => r.perSqm));
  return rows
    .filter((r) => r.perSqm > med * factor)
    .map((r) => ({
      type: "BRANCH_UTILITY_OUTLIER",
      fingerprint: `BRANCH_UTILITY_OUTLIER:${r.id}`,
      title: `${r.name} pays ${r2(r.perSqm / med)}× the median utility cost per m²`,
      description: `${r2(r.perSqm)} per m² per month vs a median of ${r2(med)} across ${rows.length} branches.`,
      departments: ["Operations", "Facilities"],
      departmentId: null,
      evidence: { records: rows.map((x) => ({ kind: "Branch", id: x.id, label: `${x.name} · ${r2(x.perSqm)}/m²/month` })), figures: { perSqm: r2(r.perSqm), median: r2(med), areaSqm: Number(r.areaSqm) }, calculation: `Utility spend over the last ${months} months ÷ ${months} ÷ floor area; flagged above ${factor} × median.` },
      impactAmount: r2((r.perSqm - med) * Number(r.areaSqm) * 12),
      confidence: "LOW",
      recommendation: "Check equipment, operating hours and tariffs at this branch; consider an energy audit or smart meters.",
    }));
}

function groupBy(xs, fn) {
  const m = {};
  for (const x of xs) (m[fn(x)] ||= []).push(x);
  return m;
}
