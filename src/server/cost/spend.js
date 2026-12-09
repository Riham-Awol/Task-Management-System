import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm, requireAnyPerm } from "@/lib/context";
import { writeAudit, diff } from "@/lib/audit";
import { D, round2 } from "@/lib/calc/money";
import { normalizeName, normalizeEmail } from "@/lib/cost/normalize";
import { costScope, resolveDepartment, assertInOrg, baseConverter, monthlyCost, seesAll, requireCostView } from "./common";

const audit = (ctx, tx, a) => writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, ...a });

// ═════════════ suppliers ═════════════
export async function saveSupplier(ctx, data) {
  requireAnyPerm(ctx, "cost.manage", "procurement.manage");
  const fields = { name: data.name, normalizedName: normalizeName(data.name), taxId: data.taxId, email: data.email, phone: data.phone, category: data.category || "OTHER", paymentTerms: data.paymentTerms, rating: data.rating ?? null, notes: data.notes };
  if (!fields.normalizedName) throw new AppError("Supplier name must contain letters or numbers.");
  if (data.id) {
    const before = await prisma.supplier.findFirst({ where: { id: data.id, orgId: ctx.orgId, deletedAt: null } });
    if (!before) throw new NotFoundError("Supplier not found.");
    const s = await prisma.supplier.update({ where: { id: before.id }, data: fields });
    const d = diff(before, s, ["name", "taxId", "email", "phone", "category", "paymentTerms", "rating"]);
    if (d) await audit(ctx, prisma, { action: "supplier.update", entityType: "Supplier", entityId: s.id, summary: `Updated supplier ${s.name}`, ...d });
    return s;
  }
  const s = await prisma.supplier.create({ data: { ...fields, orgId: ctx.orgId } });
  await audit(ctx, prisma, { action: "supplier.create", entityType: "Supplier", entityId: s.id, summary: `Added supplier ${s.name}` });
  return s;
}

export async function archiveSupplier(ctx, id) {
  requirePerm(ctx, "cost.manage");
  const s = await prisma.supplier.findFirst({ where: { id, orgId: ctx.orgId, deletedAt: null } });
  if (!s) throw new NotFoundError("Supplier not found.");
  await prisma.supplier.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit(ctx, prisma, { action: "supplier.archive", entityType: "Supplier", entityId: id, summary: `Archived supplier ${s.name}` });
}

/** Merge duplicate supplier records into one; history is re-pointed, never deleted. */
export async function mergeSuppliers(ctx, { keepId, mergeIds }) {
  requirePerm(ctx, "cost.manage");
  const ids = mergeIds.filter((x) => x !== keepId);
  if (!ids.length) throw new AppError("Choose at least one other supplier to merge.");
  const all = await prisma.supplier.findMany({ where: { orgId: ctx.orgId, id: { in: [keepId, ...ids] }, deletedAt: null } });
  if (all.length !== ids.length + 1) throw new NotFoundError("Supplier not found.");
  const keep = all.find((s) => s.id === keepId);
  await prisma.$transaction(async (tx) => {
    for (const m of ["spendTransaction", "subscription", "purchaseOrder", "supplierInvoice"]) await tx[m].updateMany({ where: { orgId: ctx.orgId, supplierId: { in: ids } }, data: { supplierId: keepId } });
    await tx.supplier.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date(), notes: `Merged into ${keep.name}` } });
    await audit(ctx, tx, { action: "supplier.merge", entityType: "Supplier", entityId: keepId, summary: `Merged ${all.filter((s) => s.id !== keepId).map((s) => s.name).join(", ")} into ${keep.name}` });
  });
}

/** Find or create a supplier by name (imports). Matches on normalized name. */
export async function supplierByName(tx, orgId, name, cache, isDemo = false) {
  if (!name) return null;
  const key = normalizeName(name);
  if (!key) return null;
  if (cache.has(key)) return cache.get(key);
  let s = await tx.supplier.findFirst({ where: { orgId, normalizedName: key, deletedAt: null } });
  if (!s) s = await tx.supplier.create({ data: { orgId, name: String(name).trim(), normalizedName: key, isDemo } });
  cache.set(key, s.id);
  return s.id;
}

export async function supplierProfile(ctx, id) {
  requireCostView(ctx);
  if (!seesAll(ctx)) throw new ForbiddenError("Supplier profiles need organization-wide cost access.");
  const s = await prisma.supplier.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!s) throw new NotFoundError("Supplier not found.");
  const [tx, pos, invoices, subs] = await Promise.all([
    prisma.spendTransaction.findMany({ where: { orgId: ctx.orgId, supplierId: id, deletedAt: null }, orderBy: { date: "desc" }, take: 200, include: { department: { select: { name: true } } } }),
    prisma.purchaseOrder.findMany({ where: { orgId: ctx.orgId, supplierId: id }, orderBy: { orderDate: "desc" }, take: 50, include: { items: true } }),
    prisma.supplierInvoice.findMany({ where: { orgId: ctx.orgId, supplierId: id }, orderBy: { invoiceDate: "desc" }, take: 50 }),
    prisma.subscription.findMany({ where: { orgId: ctx.orgId, supplierId: id } }),
  ]);
  const last12 = new Date(Date.now() - 365 * 86400000);
  const spend12 = tx.filter((t) => t.date >= last12).reduce((a, t) => a.plus(D(t.baseAmount)), D(0));
  const invoiceIssues = invoices.filter((i) => i.status === "DISCREPANCY").length;
  return { supplier: s, transactions: tx, purchaseOrders: pos, invoices, subscriptions: subs, spend12: round2(spend12).toNumber(), invoiceIssues };
}

// ═════════════ branches & workforce register ═════════════
export async function saveBranch(ctx, data) {
  requirePerm(ctx, "cost.manage");
  const fields = { name: data.name, code: data.code, city: data.city, country: data.country, areaSqm: data.areaSqm ?? null };
  if (data.id) {
    await assertInOrg("branch", ctx.orgId, data.id, "Branch");
    return prisma.branch.update({ where: { id: data.id }, data: fields });
  }
  const b = await prisma.branch.create({ data: { ...fields, orgId: ctx.orgId } });
  await audit(ctx, prisma, { action: "branch.create", entityType: "Branch", entityId: b.id, summary: `Added branch ${b.name}` });
  return b;
}

/**
 * Workforce register for cost purposes (licenses, payroll categories). Stores
 * only name, e-mail, department, branch, type and employment status — no
 * monitoring or performance data.
 */
export async function saveEmployee(ctx, data) {
  requirePerm(ctx, "cost.manage");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  const branchId = await assertInOrg("branch", ctx.orgId, data.branchId, "Branch");
  if (data.status === "TERMINATED" && !data.terminatedAt) throw new AppError("Enter the date the person left.");
  const fields = { name: data.name, email: normalizeEmail(data.email), departmentId, branchId, employmentType: data.employmentType || "EMPLOYEE", status: data.status || "ACTIVE", terminatedAt: data.status === "TERMINATED" ? data.terminatedAt : null };
  if (data.id) {
    const before = await prisma.employee.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
    if (!before) throw new NotFoundError("Person not found.");
    const e = await prisma.employee.update({ where: { id: before.id }, data: fields });
    const d = diff(before, e, ["status", "departmentId", "terminatedAt"]);
    if (d) await audit(ctx, prisma, { action: "employee.update", entityType: "Employee", entityId: e.id, summary: `Updated workforce record ${e.name}`, ...d });
    return e;
  }
  const e = await prisma.employee.create({ data: { ...fields, orgId: ctx.orgId } });
  await audit(ctx, prisma, { action: "employee.create", entityType: "Employee", entityId: e.id, summary: `Added ${e.name} to the workforce register` });
  return e;
}

// ═════════════ spend ledger ═════════════
export async function saveTransaction(ctx, data) {
  requirePerm(ctx, "cost.manage");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  const [supplierId, branchId, projectId] = await Promise.all([
    assertInOrg("supplier", ctx.orgId, data.supplierId, "Supplier"),
    assertInOrg("branch", ctx.orgId, data.branchId, "Branch"),
    assertInOrg("project", ctx.orgId, data.projectId, "Project"),
  ]);
  if (D(data.amount).isZero()) throw new AppError("Amount must not be zero.");
  const conv = await baseConverter(ctx.orgId, ctx.org.baseCurrency, data.date);
  const { baseAmount, fxRate } = conv.toBase(data.amount, data.currency);
  const fields = { date: data.date, description: data.description, supplierId, departmentId, branchId, projectId, category: data.category, amount: data.amount, currency: data.currency, baseAmount, baseCurrency: ctx.org.baseCurrency, fxRate, isOneTime: !!data.isOneTime, reference: data.reference };
  if (data.id) {
    const before = await prisma.spendTransaction.findFirst({ where: costScope(ctx, { id: data.id, deletedAt: null }) });
    if (!before) throw new NotFoundError("Transaction not found.");
    if (before.source !== "MANUAL") throw new AppError("Imported transactions cannot be edited. Delete it with a reason and re-import the corrected row.");
    const t = await prisma.spendTransaction.update({ where: { id: before.id }, data: fields });
    const d = diff(
      { ...before, amount: String(before.amount), baseAmount: String(before.baseAmount) },
      { ...t, amount: String(t.amount), baseAmount: String(t.baseAmount) },
      ["date", "description", "amount", "currency", "baseAmount", "category", "departmentId", "supplierId", "isOneTime"],
    );
    if (d) await audit(ctx, prisma, { action: "spend.update", entityType: "SpendTransaction", entityId: t.id, summary: `Edited spend "${t.description}"`, ...d });
    return t;
  }
  const t = await prisma.spendTransaction.create({ data: { ...fields, orgId: ctx.orgId, source: "MANUAL", createdById: ctx.userId } });
  await audit(ctx, prisma, { action: "spend.create", entityType: "SpendTransaction", entityId: t.id, summary: `Recorded spend "${t.description}" ${t.amount} ${t.currency}` });
  return t;
}

/** Soft delete with a reason; the row and its original values stay in the database. */
export async function deleteTransaction(ctx, { id, reason }) {
  requirePerm(ctx, "cost.manage");
  if (!String(reason || "").trim()) throw new AppError("A reason is required.");
  const t = await prisma.spendTransaction.findFirst({ where: costScope(ctx, { id, deletedAt: null }) });
  if (!t) throw new NotFoundError("Transaction not found.");
  await prisma.spendTransaction.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit(ctx, prisma, { action: "spend.delete", entityType: "SpendTransaction", entityId: id, summary: `Removed spend "${t.description}" (${t.amount} ${t.currency}): ${reason}`, before: { amount: String(t.amount), currency: t.currency } });
}

export function spendWhere(ctx, f = {}) {
  const where = costScope(ctx, { deletedAt: null });
  const endOf = (v) => new Date(`${(v instanceof Date ? v.toISOString() : String(v)).slice(0, 10)}T23:59:59.999Z`);
  if (f.from || f.to) where.date = { ...(f.from ? { gte: new Date(f.from) } : {}), ...(f.to ? { lte: endOf(f.to) } : {}) };
  if (f.category) where.category = f.category;
  if (f.supplierId) where.supplierId = f.supplierId;
  if (f.branchId) where.branchId = f.branchId;
  if (f.departmentId && seesAll(ctx)) where.departmentId = f.departmentId;
  if (f.q) where.description = { contains: String(f.q).slice(0, 100), mode: "insensitive" };
  return where;
}

export async function listTransactions(ctx, f = {}, { take = 100, skip = 0 } = {}) {
  const where = spendWhere(ctx, f);
  const [rows, count, agg] = await Promise.all([
    prisma.spendTransaction.findMany({ where, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take, skip, include: { supplier: { select: { id: true, name: true } }, department: { select: { name: true } }, branch: { select: { name: true } } } }),
    prisma.spendTransaction.count({ where }),
    prisma.spendTransaction.aggregate({ where, _sum: { baseAmount: true } }),
  ]);
  return { rows, count, total: round2(D(agg._sum.baseAmount)).toNumber() };
}

// ═════════════ subscriptions & licenses ═════════════
export async function saveSubscription(ctx, data) {
  requirePerm(ctx, "cost.manage");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  const supplierId = await assertInOrg("supplier", ctx.orgId, data.supplierId, "Supplier");
  const fields = { name: data.name, vendor: data.vendor, functionTag: data.functionTag ? String(data.functionTag).toLowerCase() : null, departmentId, supplierId, ownerEmail: data.ownerEmail, plan: data.plan, billingCycle: data.billingCycle, cost: data.cost, currency: data.currency, seatsPurchased: data.seatsPurchased ?? 0, renewalDate: data.renewalDate, autoRenew: !!data.autoRenew };
  return prisma.$transaction(async (tx) => {
    if (data.id) {
      const before = await tx.subscription.findFirst({ where: costScope(ctx, { id: data.id }) });
      if (!before) throw new NotFoundError("Subscription not found.");
      const s = await tx.subscription.update({ where: { id: before.id }, data: fields });
      // Keep a price history so increases stay visible (never overwrite silently)
      if (!D(before.cost).equals(D(s.cost)) || before.currency !== s.currency) {
        await tx.subscriptionPrice.create({ data: { subscriptionId: s.id, cost: s.cost, currency: s.currency, effectiveDate: new Date(), note: `Changed from ${before.cost} ${before.currency}` } });
      }
      const d = diff({ ...before, cost: String(before.cost) }, { ...s, cost: String(s.cost) }, ["name", "cost", "currency", "billingCycle", "seatsPurchased", "renewalDate", "autoRenew", "departmentId"]);
      if (d) await audit(ctx, tx, { action: "subscription.update", entityType: "Subscription", entityId: s.id, summary: `Updated subscription ${s.name}`, ...d });
      return s;
    }
    const s = await tx.subscription.create({ data: { ...fields, orgId: ctx.orgId, prices: { create: { cost: data.cost, currency: data.currency, effectiveDate: new Date(), note: "Initial price" } } } });
    await audit(ctx, tx, { action: "subscription.create", entityType: "Subscription", entityId: s.id, summary: `Added subscription ${s.name} (${s.cost} ${s.currency}/${s.billingCycle.toLowerCase()})` });
    return s;
  });
}

export async function cancelSubscription(ctx, { id, reason }) {
  requirePerm(ctx, "cost.manage");
  const s = await prisma.subscription.findFirst({ where: costScope(ctx, { id, status: "ACTIVE" }) });
  if (!s) throw new NotFoundError("Subscription not found.");
  await prisma.subscription.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  await audit(ctx, prisma, { action: "subscription.cancel", entityType: "Subscription", entityId: id, summary: `Marked ${s.name} as cancelled${reason ? `: ${reason}` : ""}` });
}

export async function assignLicense(ctx, { subscriptionId, email, name, lastActiveAt }) {
  requirePerm(ctx, "cost.manage");
  const s = await prisma.subscription.findFirst({ where: costScope(ctx, { id: subscriptionId }) });
  if (!s) throw new NotFoundError("Subscription not found.");
  const e = normalizeEmail(email);
  const lic = await prisma.subscriptionLicense.upsert({
    where: { subscriptionId_assigneeEmail: { subscriptionId, assigneeEmail: e } },
    update: { assigneeName: name, removedAt: null, ...(lastActiveAt ? { lastActiveAt, activitySource: "IMPORT" } : {}) },
    create: { subscriptionId, assigneeEmail: e, assigneeName: name, lastActiveAt: lastActiveAt || null, activitySource: lastActiveAt ? "IMPORT" : "NONE" },
  });
  await audit(ctx, prisma, { action: "license.assign", entityType: "Subscription", entityId: s.id, summary: `Assigned a ${s.name} license to ${e}` });
  return lic;
}

export async function removeLicense(ctx, licenseId) {
  requirePerm(ctx, "cost.manage");
  const lic = await prisma.subscriptionLicense.findFirst({ where: { id: licenseId, removedAt: null, subscription: costScope(ctx) }, include: { subscription: true } });
  if (!lic) throw new NotFoundError("License not found.");
  await prisma.subscriptionLicense.update({ where: { id: licenseId }, data: { removedAt: new Date() } });
  await audit(ctx, prisma, { action: "license.remove", entityType: "Subscription", entityId: lic.subscriptionId, summary: `Removed ${lic.subscription.name} license from ${lic.assigneeEmail}` });
}

export async function listSubscriptions(ctx) {
  const [subs, conv, leavers] = await Promise.all([
    prisma.subscription.findMany({ where: costScope(ctx), orderBy: [{ status: "asc" }, { name: "asc" }], include: { department: { select: { name: true } }, licenses: { where: { removedAt: null }, orderBy: { assigneeEmail: "asc" } }, prices: { orderBy: { effectiveDate: "desc" }, take: 5 } } }),
    baseConverter(ctx.orgId, ctx.org.baseCurrency),
    prisma.employee.findMany({ where: { orgId: ctx.orgId, status: "TERMINATED" }, select: { email: true } }),
  ]);
  const leaverSet = new Set(leavers.map((l) => l.email));
  const rows = subs.map((s) => {
    const m = conv.tryBase(monthlyCost(s), s.currency);
    const withEvidence = s.licenses.filter((l) => l.activitySource !== "NONE");
    return {
      ...s,
      monthlyBase: m === null ? null : round2(m).toNumber(),
      assigned: s.licenses.length,
      unassigned: Math.max(0, s.seatsPurchased - s.licenses.length),
      activityKnown: withEvidence.length,
      leaverLicenses: s.licenses.filter((l) => leaverSet.has(l.assigneeEmail)).length,
      utilizationPct: s.seatsPurchased > 0 ? Math.round((s.licenses.length / s.seatsPurchased) * 100) : null,
    };
  });
  const active = rows.filter((r) => r.status === "ACTIVE");
  return {
    rows,
    totals: {
      monthly: round2(active.reduce((a, r) => a.plus(D(r.monthlyBase || 0)), D(0))).toNumber(),
      seats: active.reduce((a, r) => a + r.seatsPurchased, 0),
      assigned: active.reduce((a, r) => a + r.assigned, 0),
      renewing30: active.filter((r) => r.renewalDate && r.renewalDate - Date.now() <= 30 * 86400000 && r.renewalDate >= Date.now()).length,
    },
    missingRates: [...conv.missing],
  };
}

// ═════════════ budgets ═════════════
export async function saveBudget(ctx, data) {
  requirePerm(ctx, "cost.manage");
  if (data.periodEnd < data.periodStart) throw new AppError("Period end must be after the start.");
  const departmentId = await resolveDepartment(ctx, data.departmentId);
  const branchId = await assertInOrg("branch", ctx.orgId, data.branchId, "Branch");
  const fields = { name: data.name, departmentId, branchId, category: data.category || null, periodStart: data.periodStart, periodEnd: data.periodEnd, amount: data.amount };
  if (data.id) {
    const before = await prisma.costBudget.findFirst({ where: costScope(ctx, { id: data.id }) });
    if (!before) throw new NotFoundError("Budget not found.");
    const b = await prisma.costBudget.update({ where: { id: before.id }, data: fields });
    const d = diff({ ...before, amount: String(before.amount) }, { ...b, amount: String(b.amount) }, ["amount", "periodStart", "periodEnd", "category", "departmentId"]);
    if (d) await audit(ctx, prisma, { action: "costbudget.update", entityType: "CostBudget", entityId: b.id, summary: `Changed budget ${b.name}`, ...d });
    return b;
  }
  const b = await prisma.costBudget.create({ data: { ...fields, orgId: ctx.orgId } });
  await audit(ctx, prisma, { action: "costbudget.create", entityType: "CostBudget", entityId: b.id, summary: `Created budget ${b.name}: ${b.amount} ${ctx.org.baseCurrency}` });
  return b;
}

export async function deleteBudget(ctx, id) {
  requirePerm(ctx, "cost.manage");
  const b = await prisma.costBudget.findFirst({ where: costScope(ctx, { id }) });
  if (!b) throw new NotFoundError("Budget not found.");
  await prisma.costBudget.delete({ where: { id } });
  await audit(ctx, prisma, { action: "costbudget.delete", entityType: "CostBudget", entityId: id, summary: `Deleted budget ${b.name}`, before: { amount: String(b.amount) } });
}

/** Budgets with actual spend from the ledger (base currency). */
export async function budgetsWithSpend(ctx, { orgWide = false } = {}) {
  const where = orgWide ? { orgId: ctx.orgId } : costScope(ctx);
  const budgets = await prisma.costBudget.findMany({ where, orderBy: { periodStart: "desc" }, include: { department: { select: { name: true } }, branch: { select: { name: true } } } });
  const out = [];
  for (const b of budgets) {
    const agg = await prisma.spendTransaction.aggregate({
      where: { orgId: ctx.orgId, deletedAt: null, date: { gte: b.periodStart, lte: new Date(b.periodEnd.getTime() + 86400000 - 1) }, ...(b.departmentId ? { departmentId: b.departmentId } : {}), ...(b.branchId ? { branchId: b.branchId } : {}), ...(b.category ? { category: b.category } : {}) },
      _sum: { baseAmount: true },
    });
    const spent = D(agg._sum.baseAmount);
    out.push({ ...b, departmentName: b.department?.name || null, spent: round2(spent).toNumber(), remaining: round2(D(b.amount).minus(spent)).toNumber(), utilizationPct: D(b.amount).gt(0) ? round2(spent.div(D(b.amount)).times(100)).toNumber() : null });
  }
  return out;
}
