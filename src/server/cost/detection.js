import { emitEvent } from "@/server/platform/webhooks";
import { runAutomations } from "@/server/platform/automation";
import { appUrl } from "@/lib/email";
import { prisma } from "@/lib/db";
import { requirePerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { D, round2 } from "@/lib/calc/money";
import * as rules from "@/lib/cost/detection";
import { baseConverter, monthlyCost, departmentNames } from "./common";

const DAY = 86400000;

/** Gather the organization's data in base currency and run every detection rule. */
export async function detectFindings(org, now = new Date()) {
  const orgId = org.id;
  const conv = await baseConverter(orgId, org.baseCurrency);
  const toBase = (amt, cur) => {
    const v = conv.tryBase(amt, cur);
    return v === null ? null : round2(v).toNumber();
  };
  const deptNames = await departmentNames(orgId);
  const dn = (id) => (id ? deptNames[id] || null : null);
  const since = new Date(now.getTime() - 400 * DAY);

  const [invoices, txs, poItems, invItems, subs, employees, budgets, suppliers, branches] = await Promise.all([
    prisma.supplierInvoice.findMany({ where: { orgId, invoiceDate: { gte: since } }, include: { supplier: { select: { name: true } }, items: true } }),
    prisma.spendTransaction.findMany({ where: { orgId, deletedAt: null, date: { gte: since } }, include: { supplier: { select: { name: true } } } }),
    prisma.purchaseOrderItem.findMany({ where: { purchaseOrder: { orgId, orderDate: { gte: since }, status: { notIn: ["DRAFT", "REJECTED"] } } }, include: { purchaseOrder: { select: { supplierId: true, currency: true, orderDate: true, departmentId: true, supplier: { select: { name: true } } } } } }),
    prisma.supplierInvoiceItem.findMany({ where: { purchaseOrderItemId: null, invoice: { orgId, invoiceDate: { gte: since }, status: { not: "REJECTED" } } }, include: { invoice: { select: { supplierId: true, currency: true, invoiceDate: true, departmentId: true, supplier: { select: { name: true } } } } } }),
    prisma.subscription.findMany({ where: { orgId }, include: { licenses: true } }),
    prisma.employee.findMany({ where: { orgId }, select: { email: true, status: true, terminatedAt: true, departmentId: true } }),
    prisma.costBudget.findMany({ where: { orgId } }),
    prisma.supplier.findMany({ where: { orgId, deletedAt: null }, select: { id: true, name: true, normalizedName: true, taxId: true } }),
    prisma.branch.findMany({ where: { orgId, archivedAt: null }, select: { id: true, name: true, areaSqm: true } }),
  ]);

  const invRows = invoices.flatMap((i) => {
    const b = toBase(i.total, i.currency);
    return b === null ? [] : [{ id: i.id, supplierId: i.supplierId, supplierName: i.supplier.name, invoiceNumber: i.invoiceNumber, normalizedNumber: i.normalizedNumber, invoiceDate: i.invoiceDate, baseTotal: b, status: i.status, departmentId: i.departmentId, departmentName: dn(i.departmentId) }];
  });
  const txRows = txs.map((t) => ({ id: t.id, date: t.date, supplierId: t.supplierId, supplierName: t.supplier?.name || null, description: t.description, baseAmount: Number(t.baseAmount), category: t.category, isOneTime: t.isOneTime, departmentId: t.departmentId, departmentName: dn(t.departmentId), branchId: t.branchId }));

  const lines = [
    ...poItems.flatMap((p) => {
      const b = toBase(p.unitPrice, p.purchaseOrder.currency);
      return b === null ? [] : [{ id: p.purchaseOrderId, kind: "PurchaseOrder", supplierId: p.purchaseOrder.supplierId, supplierName: p.purchaseOrder.supplier.name, itemKey: p.itemKey, description: p.description, baseUnitPrice: b, quantity: Number(p.quantity), date: p.purchaseOrder.orderDate, departmentId: p.purchaseOrder.departmentId, departmentName: dn(p.purchaseOrder.departmentId) }];
    }),
    ...invItems.flatMap((p) => {
      const b = toBase(p.unitPrice, p.invoice.currency);
      return b === null ? [] : [{ id: p.invoiceId, kind: "SupplierInvoice", supplierId: p.invoice.supplierId, supplierName: p.invoice.supplier.name, itemKey: p.itemKey, description: p.description, baseUnitPrice: b, quantity: Number(p.quantity), date: p.invoice.invoiceDate, departmentId: p.invoice.departmentId, departmentName: dn(p.invoice.departmentId) }];
    }),
  ];

  const subRows = subs.map((s) => ({ id: s.id, name: s.name, vendor: s.vendor, supplierId: s.supplierId, functionTag: s.functionTag, status: s.status, departmentId: s.departmentId, departmentName: dn(s.departmentId), monthlyBaseCost: toBase(monthlyCost(s), s.currency) ?? 0, seatsPurchased: s.seatsPurchased, renewalDate: s.renewalDate, autoRenew: s.autoRenew, licenses: s.licenses }));
  const empRows = employees.map((e) => ({ ...e, departmentName: dn(e.departmentId) }));

  const budgetRows = budgets.map((b) => {
    const end = new Date(b.periodEnd.getTime() + DAY - 1);
    const spent = txRows.filter((t) => t.date >= b.periodStart && t.date <= end && (!b.departmentId || t.departmentId === b.departmentId) && (!b.branchId || t.branchId === b.branchId) && (!b.category || t.category === b.category)).reduce((s, t) => s.plus(D(t.baseAmount)), D(0));
    return { id: b.id, name: b.name, departmentId: b.departmentId, departmentName: dn(b.departmentId), periodStart: b.periodStart, periodEnd: b.periodEnd, amount: Number(b.amount), spent: spent.toNumber() };
  });

  const utilSince = new Date(now.getTime() - 91 * DAY);
  const branchRows = branches.map((b) => ({ ...b, utilitySpend: txRows.filter((t) => t.branchId === b.id && t.category === "UTILITIES" && t.date >= utilSince).reduce((s, t) => s + t.baseAmount, 0) }));

  // Invoice discrepancies use the stored match result (recomputed on save/re-check)
  const matches = invoices.filter((i) => i.matchResult && i.status === "DISCREPANCY").map((i) => ({ invoice: { id: i.id, invoiceNumber: i.invoiceNumber, supplierName: i.supplier.name, departmentId: i.departmentId, departmentName: dn(i.departmentId), rate: i.currency === org.baseCurrency ? 1 : conv.rates[i.currency] || 0 }, result: i.matchResult }));

  return [
    ...rules.duplicateInvoices(invRows),
    ...rules.duplicatePayments(txRows),
    ...rules.priceIncreases(lines, { now }),
    ...rules.priceVariance(lines, { now }),
    ...rules.invoiceDiscrepancies(matches),
    ...rules.licenseFindings(subRows, empRows, { now }),
    ...rules.subscriptionOverlaps(subRows),
    ...rules.unusualAmounts(txRows, { now }),
    ...rules.untrackedRecurring(txRows, subRows, { now }),
    ...rules.spendIncreases(txRows, { now }),
    ...rules.budgetFindings(budgetRows, { now }),
    ...rules.duplicateSuppliers(suppliers),
    ...rules.branchUtilityOutliers(branchRows),
  ].map((f) => ({ ...f, missingRates: [...conv.missing] }));
}

/**
 * Persist findings idempotently (by fingerprint). Dismissed or converted findings
 * keep their status; open findings no longer detected are marked RESOLVED.
 */
export async function runDetection(org, { now = new Date(), actorId = null } = {}) {
  const findings = await detectFindings(org, now);
  const existing = await prisma.costFinding.findMany({ where: { orgId: org.id }, select: { id: true, fingerprint: true, status: true } });
  const byFp = new Map(existing.map((e) => [e.fingerprint, e]));
  let created = 0, refreshed = 0;
  const newFindings = [];
  const seen = new Set();
  for (const f of findings) {
    if (seen.has(f.fingerprint)) continue;
    seen.add(f.fingerprint);
    const data = { type: f.type, title: f.title.slice(0, 300), description: f.description.slice(0, 2000), departments: f.departments, departmentId: f.departmentId, evidence: f.evidence, impactAmount: f.impactAmount === null || f.impactAmount === undefined ? null : String(f.impactAmount), confidence: f.confidence, recommendation: f.recommendation, lastSeenAt: now };
    const ex = byFp.get(f.fingerprint);
    if (ex) {
      await prisma.costFinding.update({ where: { id: ex.id }, data: { ...data, ...(ex.status === "RESOLVED" ? { status: "OPEN" } : {}) } });
      refreshed++;
    } else {
      const row = await prisma.costFinding.create({ data: { ...data, orgId: org.id, fingerprint: f.fingerprint, detectedAt: now } });
      newFindings.push(row);
      created++;
    }
  }
  const stale = existing.filter((e) => e.status === "OPEN" && !seen.has(e.fingerprint)).map((e) => e.id);
  if (stale.length) await prisma.costFinding.updateMany({ where: { id: { in: stale } }, data: { status: "RESOLVED" } });
  if (actorId) await writeAudit(prisma, { orgId: org.id, actorId, action: "cost.detect", entityType: "CostFinding", summary: `Ran leakage detection: ${created} new, ${refreshed} refreshed, ${stale.length} no longer detected` });
  for (const f of newFindings) {
    await emitEvent(prisma, org.id, "finding.detected", { id: f.id, type: f.type, title: f.title, confidence: f.confidence, estimatedAnnualImpact: f.impactAmount === null ? null : String(f.impactAmount), currency: org.baseCurrency, departments: f.departments, url: appUrl(`/o/${org.slug}/cost/leakage`) });
  }
  const automation = await runAutomations(org, newFindings, { now });
  return { created, refreshed, resolved: stale.length, total: seen.size, automation };
}

export async function runDetectionForCtx(ctx) {
  requirePerm(ctx, "cost.manage");
  return runDetection(ctx.org, { actorId: ctx.userId });
}
