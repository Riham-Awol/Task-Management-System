import { D, pct, round2, sumConverted, makeConverter } from "./money.js";

/**
 * Project / organization financial figures.
 *
 * Definitions (all documented in docs/FINANCE.md):
 *  - Total revenue          = agreed contract value
 *  - Total invoiced         = sum of issued invoices (not draft, not cancelled)
 *  - Collected revenue      = sum of CONFIRMED payments (cash basis)
 *  - Outstanding balance    = total invoiced − confirmed payments allocated to those invoices
 *  - Recognized revenue     = total invoiced + confirmed payments not allocated to any invoice
 *                             (accrual view: what has been billed or received)
 *  - Actual project cost    = sum of APPROVED expenses (pending/rejected never count)
 *  - Actual profit          = recognized revenue − actual cost
 *  - Cash profit            = collected revenue − actual cost
 *  - Remaining budget       = approved budget − actual cost
 *  - Profit margin          = actual profit / recognized revenue × 100 (null if revenue is 0)
 *  - Estimated profit       = contract value − estimated cost
 *
 * Amounts in other currencies are converted into `currency` with manual rates.
 */
export function computeFinancials({
  currency,
  baseCurrency = currency,
  rates = {},
  contractValue = 0,
  budget = 0,
  estimatedCost = 0,
  invoices = [],
  payments = [],
  expenses = [],
}) {
  const conv = makeConverter(baseCurrency, rates);

  const issuedInvoices = invoices.filter((i) => i.status !== "DRAFT" && i.status !== "CANCELLED");
  const issuedIds = new Set(issuedInvoices.map((i) => i.id));
  const confirmed = payments.filter((p) => p.status === "CONFIRMED");
  const allocated = confirmed.filter((p) => p.invoiceId && issuedIds.has(p.invoiceId));
  const unallocated = confirmed.filter((p) => !p.invoiceId || !issuedIds.has(p.invoiceId));

  const totalInvoiced = sumConverted(issuedInvoices, conv, currency, "total");
  const collected = sumConverted(confirmed, conv, currency);
  const allocatedSum = sumConverted(allocated, conv, currency);
  const unallocatedSum = sumConverted(unallocated, conv, currency);

  const approved = expenses.filter((e) => e.status === "APPROVED");
  const pending = expenses.filter((e) => e.status === "PENDING");
  const actualCost = sumConverted(approved, conv, currency);
  const pendingExpenses = sumConverted(pending, conv, currency);

  const contract = D(contractValue);
  const budgetD = D(budget);
  const outstandingRaw = totalInvoiced.minus(allocatedSum);
  const outstanding = outstandingRaw.isNegative() ? D(0) : outstandingRaw;
  const recognized = totalInvoiced.plus(unallocatedSum);
  const actualProfit = recognized.minus(actualCost);
  const cashProfit = collected.minus(actualCost);
  const remainingBudget = budgetD.minus(actualCost);
  const uninvoiced = contract.minus(totalInvoiced);

  return {
    currency,
    contractValue: round2(contract).toNumber(),
    budget: round2(budgetD).toNumber(),
    estimatedCost: round2(estimatedCost).toNumber(),
    totalInvoiced: round2(totalInvoiced).toNumber(),
    collected: round2(collected).toNumber(),
    outstanding: round2(outstanding).toNumber(),
    uninvoiced: round2(uninvoiced.isNegative() ? 0 : uninvoiced).toNumber(),
    unpaidContract: round2(contract.minus(collected).isNegative() ? 0 : contract.minus(collected)).toNumber(),
    recognizedRevenue: round2(recognized).toNumber(),
    actualCost: round2(actualCost).toNumber(),
    pendingExpenses: round2(pendingExpenses).toNumber(),
    remainingBudget: round2(remainingBudget).toNumber(),
    budgetUtilization: pct(actualCost, budgetD),
    estimatedProfit: round2(contract.minus(D(estimatedCost))).toNumber(),
    estimatedMargin: pct(contract.minus(D(estimatedCost)), contract),
    actualProfit: round2(actualProfit).toNumber(),
    cashProfit: round2(cashProfit).toNumber(),
    profitMargin: pct(actualProfit, recognized),
    cashMargin: pct(cashProfit, collected),
    collectionRate: pct(collected, totalInvoiced),
    missingRates: [...conv.missing],
  };
}

/** Invoice line + totals. Each line rounds to cents; totals sum rounded lines. */
export function computeInvoiceLine({ quantity, unitPrice, discountPct = 0, taxPct = 0 }) {
  const base = D(quantity).times(D(unitPrice));
  const discount = round2(base.times(D(discountPct)).div(100));
  const net = round2(base).minus(discount);
  const tax = round2(net.times(D(taxPct)).div(100));
  return { base: round2(base), discount, net, tax, amount: net.plus(tax) };
}

export function computeInvoiceTotals(items) {
  let subtotal = D(0), discountTotal = D(0), taxTotal = D(0);
  const lines = items.map((it) => {
    const l = computeInvoiceLine(it);
    subtotal = subtotal.plus(l.base);
    discountTotal = discountTotal.plus(l.discount);
    taxTotal = taxTotal.plus(l.tax);
    return { ...it, amount: l.amount.toFixed(2) };
  });
  const total = subtotal.minus(discountTotal).plus(taxTotal);
  return {
    lines,
    subtotal: subtotal.toFixed(2),
    discountTotal: discountTotal.toFixed(2),
    taxTotal: taxTotal.toFixed(2),
    total: total.toFixed(2),
  };
}

function startOfDayUTC(d) {
  const x = new Date(d);
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
}

/** Display status for an invoice given confirmed payments allocated to it. */
export function deriveInvoiceStatus({ status, total, paid, dueDate, now = new Date() }) {
  if (status === "CANCELLED" || status === "DRAFT") return status;
  const t = D(total), p = D(paid);
  if (p.gte(t) && t.gt(0)) return "PAID";
  if (dueDate && startOfDayUTC(now) > startOfDayUTC(dueDate)) return "OVERDUE";
  if (p.gt(0)) return "PARTIALLY_PAID";
  return "SENT";
}

/** Stored status after a payment change (OVERDUE is derived at read time). */
export function invoicePaymentStatus({ status, total, paid }) {
  if (status === "CANCELLED" || status === "DRAFT") return status;
  const t = D(total), p = D(paid);
  if (p.gte(t) && t.gt(0)) return "PAID";
  if (p.gt(0)) return "PARTIALLY_PAID";
  return "SENT";
}

/** Payment schedule status: Pending, Partially Paid, Paid, Overdue, Cancelled, Refunded. */
export function deriveScheduleStatus({ amount, paid, dueDate, cancelledAt, refundedAt, now = new Date() }) {
  if (cancelledAt) return "CANCELLED";
  if (refundedAt) return "REFUNDED";
  const a = D(amount), p = D(paid);
  if (p.gte(a) && a.gt(0)) return "PAID";
  if (dueDate && startOfDayUTC(now) > startOfDayUTC(dueDate)) return "OVERDUE";
  if (p.gt(0)) return "PARTIALLY_PAID";
  return "PENDING";
}

/**
 * Validate a payment allocation against an invoice. Prevents over-allocation and
 * currency mismatch. Returns null when valid, otherwise an error message.
 */
export function validateAllocation({ invoice, alreadyPaid, amount, currency }) {
  if (!invoice) return null;
  if (invoice.status === "CANCELLED") return "Cannot record a payment against a cancelled invoice.";
  if (invoice.status === "DRAFT") return "Send the invoice before recording payments against it.";
  if (invoice.currency !== currency) return `Payment currency must match invoice currency (${invoice.currency}).`;
  const remaining = D(invoice.total).minus(D(alreadyPaid));
  if (D(amount).lte(0)) return "Amount must be greater than zero.";
  if (D(amount).gt(remaining)) return `Amount exceeds the invoice balance (${remaining.toFixed(2)} ${invoice.currency}).`;
  return null;
}

/** Monthly bucket helper: returns [{month:'2026-01', ...zeros}] for the last n months up to `end`. */
export function monthBuckets(end = new Date(), n = 12) {
  const out = [];
  const e = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export function monthKey(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
