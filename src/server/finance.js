import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm, getAccessibleProject, hasPerm, assertMember, projectScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify, usersWithPermission } from "@/lib/notify";
import { computeFinancials, computeInvoiceTotals, validateAllocation, invoicePaymentStatus, deriveScheduleStatus, monthBuckets, monthKey } from "@/lib/calc/finance";
import { crossedThresholds, deadlineBudgetRisk, budgetAlertLabel } from "@/lib/calc/budget";
import { D, makeConverter, round2 } from "@/lib/calc/money";
import { getRates } from "@/server/org";
import { projectProgress } from "@/lib/calc/health";

const fmtD = (d) => new Date(d).toISOString().slice(0, 10);

// ═════════════════════════ invoices ═════════════════════════
async function nextInvoiceNumber(tx, orgId) {
  const org = await tx.organization.update({ where: { id: orgId }, data: { nextInvoiceNumber: { increment: 1 } }, select: { nextInvoiceNumber: true, invoicePrefix: true } });
  const n = org.nextInvoiceNumber - 1;
  return `${org.invoicePrefix}-${new Date().getUTCFullYear()}-${String(n).padStart(4, "0")}`;
}

async function validateInvoiceRefs(ctx, data) {
  const client = await prisma.client.findFirst({ where: { id: data.clientId, orgId: ctx.orgId } });
  if (!client) throw new NotFoundError("Client not found.");
  if (data.projectId) {
    const p = await getAccessibleProject(ctx, data.projectId);
    if (p.clientId && p.clientId !== client.id) throw new AppError("The project belongs to a different client.");
  }
  if (data.milestoneId) {
    const m = await prisma.milestone.findFirst({ where: { id: data.milestoneId, orgId: ctx.orgId, ...(data.projectId ? { projectId: data.projectId } : {}) } });
    if (!m) throw new NotFoundError("Milestone not found.");
  }
}

export async function saveInvoice(ctx, data) {
  requirePerm(ctx, "finance.manage");
  if (new Date(data.dueDate) < new Date(data.issueDate)) throw new AppError("Due date must be on or after the issue date.");
  if (!data.items?.length) throw new AppError("Add at least one line item.");
  await validateInvoiceRefs(ctx, data);
  const totals = computeInvoiceTotals(data.items);
  const header = { clientId: data.clientId, projectId: data.projectId, milestoneId: data.milestoneId, currency: data.currency, issueDate: data.issueDate, dueDate: data.dueDate, notes: data.notes, terms: data.terms, subtotal: totals.subtotal, discountTotal: totals.discountTotal, taxTotal: totals.taxTotal, total: totals.total };
  const items = totals.lines.map((l, i) => ({ description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, discountPct: String(l.discountPct || 0), taxPct: String(l.taxPct || 0), amount: l.amount, order: i }));
  return prisma.$transaction(async (tx) => {
    if (data.id) {
      const inv = await tx.invoice.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
      if (!inv) throw new NotFoundError();
      if (inv.status !== "DRAFT") throw new AppError("Only draft invoices can be edited. Cancel and reissue instead.");
      await tx.invoiceItem.deleteMany({ where: { invoiceId: inv.id } });
      const updated = await tx.invoice.update({ where: { id: inv.id }, data: { ...header, items: { create: items } } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "invoice.update", entityType: "Invoice", entityId: inv.id, projectId: data.projectId, summary: `Updated draft invoice ${inv.number}: total ${inv.total} → ${totals.total} ${data.currency}`, before: { total: String(inv.total) }, after: { total: totals.total }, ip: ctx.ip });
      return updated;
    }
    const number = await nextInvoiceNumber(tx, ctx.orgId);
    const inv = await tx.invoice.create({ data: { ...header, orgId: ctx.orgId, number, createdById: ctx.userId, items: { create: items } } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "invoice.create", entityType: "Invoice", entityId: inv.id, projectId: data.projectId, summary: `Created invoice ${number} for ${totals.total} ${data.currency}`, after: { total: totals.total, currency: data.currency }, ip: ctx.ip });
    return inv;
  });
}

async function loadInvoice(ctx, id) {
  const inv = await prisma.invoice.findFirst({ where: { id, orgId: ctx.orgId }, include: { client: true, project: true } });
  if (!inv) throw new NotFoundError("Invoice not found.");
  return inv;
}

export async function sendInvoice(ctx, invoiceId) {
  requirePerm(ctx, "finance.manage");
  const inv = await loadInvoice(ctx, invoiceId);
  if (inv.status !== "DRAFT") throw new AppError("Invoice already issued.");
  if (D(inv.total).lte(0)) throw new AppError("Invoice total must be greater than zero.");
  await prisma.invoice.update({ where: { id: inv.id }, data: { status: "SENT", sentAt: new Date() } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "invoice.issue", entityType: "Invoice", entityId: inv.id, projectId: inv.projectId, summary: `Issued invoice ${inv.number} (${inv.total} ${inv.currency}) to ${inv.client.name}`, ip: ctx.ip });
  if (inv.project?.clientPortalEnabled) {
    const clientUsers = await prisma.membership.findMany({ where: { orgId: ctx.orgId, clientId: inv.clientId, status: "ACTIVE" }, select: { userId: true } });
    await notify(prisma, { orgId: ctx.orgId, userIds: clientUsers.map((c) => c.userId), type: "PAYMENT", title: `New invoice ${inv.number}`, body: `${inv.total} ${inv.currency} due ${fmtD(inv.dueDate)}`, link: `/portal/${ctx.org.slug}/invoices` });
  }
}

export async function cancelInvoice(ctx, invoiceId, reason) {
  requirePerm(ctx, "finance.manage");
  const inv = await loadInvoice(ctx, invoiceId);
  if (inv.status === "CANCELLED") throw new AppError("Invoice is already cancelled.");
  const paid = await prisma.payment.count({ where: { invoiceId: inv.id, status: { in: ["CONFIRMED", "PENDING"] } } });
  if (paid) throw new AppError("Refund or cancel the payments allocated to this invoice first.");
  await prisma.invoice.update({ where: { id: inv.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "invoice.cancel", entityType: "Invoice", entityId: inv.id, projectId: inv.projectId, summary: `Cancelled invoice ${inv.number}${reason ? `: ${reason}` : ""}`, ip: ctx.ip });
}

export async function deleteDraftInvoice(ctx, invoiceId) {
  requirePerm(ctx, "finance.manage");
  const inv = await loadInvoice(ctx, invoiceId);
  if (inv.status !== "DRAFT") throw new AppError("Only drafts can be deleted.");
  await prisma.invoice.delete({ where: { id: inv.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "invoice.delete", entityType: "Invoice", entityId: inv.id, projectId: inv.projectId, summary: `Deleted draft invoice ${inv.number}`, ip: ctx.ip });
}

export async function invoicePaid(db, invoiceId) {
  const agg = await db.payment.aggregate({ where: { invoiceId, status: "CONFIRMED" }, _sum: { amount: true } });
  return D(agg._sum.amount || 0);
}

// ═════════════════════════ payments ═════════════════════════
async function refreshInvoiceStatus(tx, invoiceId) {
  if (!invoiceId) return;
  const inv = await tx.invoice.findUnique({ where: { id: invoiceId } });
  const paid = await invoicePaid(tx, invoiceId);
  const status = invoicePaymentStatus({ status: inv.status, total: inv.total, paid });
  if (status !== inv.status) await tx.invoice.update({ where: { id: invoiceId }, data: { status } });
}

export async function refreshScheduleStatus(tx, scheduleId, now = new Date()) {
  if (!scheduleId) return;
  const s = await tx.paymentSchedule.findUnique({ where: { id: scheduleId } });
  const agg = await tx.payment.aggregate({ where: { scheduleId, status: "CONFIRMED" }, _sum: { amount: true } });
  const status = deriveScheduleStatus({ ...s, paid: agg._sum.amount || 0, now });
  if (status !== s.status) await tx.paymentSchedule.update({ where: { id: scheduleId }, data: { status } });
  return status;
}

/**
 * Record a client payment. Runs in a transaction that row-locks the invoice and
 * schedule so concurrent recordings cannot over-allocate.
 */
export async function recordPayment(ctx, data) {
  requirePerm(ctx, "finance.manage");
  let { clientId, projectId } = data;
  if (projectId) {
    const p = await getAccessibleProject(ctx, projectId);
    clientId = clientId || p.clientId;
  }
  if (clientId && !(await prisma.client.findFirst({ where: { id: clientId, orgId: ctx.orgId } }))) throw new NotFoundError("Client not found.");

  const payment = await prisma.$transaction(async (tx) => {
    let invoice = null, schedule = null;
    if (data.invoiceId) {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${data.invoiceId} AND "orgId" = ${ctx.orgId} FOR UPDATE`;
      invoice = await tx.invoice.findFirst({ where: { id: data.invoiceId, orgId: ctx.orgId } });
      if (!invoice) throw new NotFoundError("Invoice not found.");
      if (clientId && invoice.clientId !== clientId) throw new AppError("Invoice belongs to a different client.");
      if (projectId && invoice.projectId && invoice.projectId !== projectId) throw new AppError("Invoice belongs to a different project.");
      clientId = invoice.clientId;
      projectId = projectId || invoice.projectId;
      const err = validateAllocation({ invoice, alreadyPaid: await invoicePaid(tx, invoice.id), amount: data.amount, currency: data.currency });
      if (err) throw new AppError(err);
    }
    if (data.scheduleId) {
      await tx.$queryRaw`SELECT id FROM "PaymentSchedule" WHERE id = ${data.scheduleId} AND "orgId" = ${ctx.orgId} FOR UPDATE`;
      schedule = await tx.paymentSchedule.findFirst({ where: { id: data.scheduleId, orgId: ctx.orgId } });
      if (!schedule) throw new NotFoundError("Payment schedule not found.");
      if (schedule.cancelledAt) throw new AppError("This scheduled payment was cancelled.");
      if (schedule.currency !== data.currency) throw new AppError(`Payment currency must match the schedule (${schedule.currency}).`);
      if (projectId && schedule.projectId !== projectId) throw new AppError("Schedule belongs to a different project.");
      projectId = schedule.projectId;
      const agg = await tx.payment.aggregate({ where: { scheduleId: schedule.id, status: "CONFIRMED" }, _sum: { amount: true } });
      if (D(agg._sum.amount || 0).plus(D(data.amount)).gt(D(schedule.amount))) throw new AppError(`Amount exceeds the scheduled balance (${D(schedule.amount).minus(D(agg._sum.amount || 0)).toFixed(2)} ${schedule.currency}).`);
      if (!invoice && schedule.invoiceId) throw new AppError("This scheduled payment is invoiced — record the payment against its invoice.");
    }
    // Duplicate detection when no reference is given
    if (!data.reference) {
      const dayStart = new Date(fmtD(data.receivedAt) + "T00:00:00.000Z");
      const dup = await tx.payment.findFirst({ where: { orgId: ctx.orgId, clientId, projectId, invoiceId: data.invoiceId, amount: data.amount, method: data.method, receivedAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86400000) }, status: { not: "CANCELLED" } } });
      if (dup) throw new AppError("An identical payment was already recorded for this day. Add a reference number if this is a separate payment.");
    } else {
      const dup = await tx.payment.findFirst({ where: { orgId: ctx.orgId, method: data.method, reference: data.reference } });
      if (dup) throw new AppError(`A ${data.method.replace("_", " ").toLowerCase()} payment with reference "${data.reference}" already exists.`);
    }
    const p = await tx.payment.create({
      data: { orgId: ctx.orgId, clientId, projectId, invoiceId: data.invoiceId, scheduleId: data.scheduleId, amount: data.amount, currency: data.currency, receivedAt: data.receivedAt, method: data.method, reference: data.reference, notes: data.notes, status: data.status, recordedById: ctx.userId },
    });
    await refreshInvoiceStatus(tx, p.invoiceId);
    await refreshScheduleStatus(tx, p.scheduleId);
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "payment.record", entityType: "Payment", entityId: p.id, projectId, summary: `Recorded ${data.status.toLowerCase()} payment of ${data.amount} ${data.currency}${invoice ? ` against ${invoice.number}` : ""}${data.reference ? ` (ref ${data.reference})` : ""}`, after: { amount: data.amount, currency: data.currency, method: data.method, reference: data.reference, status: data.status }, ip: ctx.ip });
    return p;
  });
  if (projectId) {
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    await notify(prisma, { orgId: ctx.orgId, userIds: [project.managerId], excludeUserId: ctx.userId, type: "PAYMENT", title: `Payment received: ${data.amount} ${data.currency}`, body: project.name, link: `/o/${ctx.org.slug}/projects/${projectId}/finance` });
  }
  return payment;
}

export async function changePaymentStatus(ctx, { paymentId, status, reason }) {
  requirePerm(ctx, "finance.manage");
  const p = await prisma.payment.findFirst({ where: { id: paymentId, orgId: ctx.orgId } });
  if (!p) throw new NotFoundError();
  const allowed = { PENDING: ["CONFIRMED", "CANCELLED"], CONFIRMED: ["REFUNDED"], REFUNDED: [], CANCELLED: [] };
  if (!allowed[p.status].includes(status)) throw new AppError(`Cannot change a ${p.status.toLowerCase()} payment to ${status.toLowerCase()}.`);
  await prisma.$transaction(async (tx) => {
    if (status === "CONFIRMED" && p.invoiceId) {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${p.invoiceId} FOR UPDATE`;
      const inv = await tx.invoice.findUnique({ where: { id: p.invoiceId } });
      const err = validateAllocation({ invoice: inv, alreadyPaid: await invoicePaid(tx, inv.id), amount: p.amount, currency: p.currency });
      if (err) throw new AppError(err);
    }
    await tx.payment.update({ where: { id: p.id }, data: { status } });
    if (status === "REFUNDED" && p.scheduleId) {
      const remaining = await tx.payment.count({ where: { scheduleId: p.scheduleId, status: "CONFIRMED", id: { not: p.id } } });
      if (!remaining) await tx.paymentSchedule.update({ where: { id: p.scheduleId }, data: { refundedAt: new Date() } });
    }
    await refreshInvoiceStatus(tx, p.invoiceId);
    await refreshScheduleStatus(tx, p.scheduleId);
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: `payment.${status.toLowerCase()}`, entityType: "Payment", entityId: p.id, projectId: p.projectId, summary: `Payment of ${p.amount} ${p.currency} marked ${status.toLowerCase()}: ${reason}`, before: { status: p.status }, after: { status }, ip: ctx.ip });
  });
}

// ═════════════════════════ schedules ═════════════════════════
export async function saveSchedule(ctx, data) {
  requirePerm(ctx, "finance.manage");
  const project = await getAccessibleProject(ctx, data.projectId);
  if (data.milestoneId && !(await prisma.milestone.findFirst({ where: { id: data.milestoneId, projectId: project.id } }))) throw new NotFoundError("Milestone not found.");
  if (data.invoiceId) {
    const inv = await prisma.invoice.findFirst({ where: { id: data.invoiceId, orgId: ctx.orgId } });
    if (!inv) throw new NotFoundError("Invoice not found.");
    if (inv.currency !== data.currency) throw new AppError("Schedule currency must match the invoice currency.");
  }
  const payload = { title: data.title, type: data.type, amount: data.amount, currency: data.currency, dueDate: data.dueDate, milestoneId: data.milestoneId, invoiceId: data.invoiceId, clientId: project.clientId };
  return prisma.$transaction(async (tx) => {
    let s;
    if (data.id) {
      const existing = await tx.paymentSchedule.findFirst({ where: { id: data.id, orgId: ctx.orgId, projectId: project.id } });
      if (!existing) throw new NotFoundError();
      const paid = await tx.payment.aggregate({ where: { scheduleId: existing.id, status: "CONFIRMED" }, _sum: { amount: true } });
      if (D(data.amount).lt(D(paid._sum.amount || 0))) throw new AppError("Amount cannot be lower than what has already been paid.");
      s = await tx.paymentSchedule.update({ where: { id: existing.id }, data: payload });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "schedule.update", entityType: "PaymentSchedule", entityId: s.id, projectId: project.id, summary: `Updated scheduled payment "${s.title}"`, before: { amount: String(existing.amount), dueDate: existing.dueDate }, after: { amount: data.amount, dueDate: data.dueDate }, ip: ctx.ip });
    } else {
      s = await tx.paymentSchedule.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, createdById: ctx.userId } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "schedule.create", entityType: "PaymentSchedule", entityId: s.id, projectId: project.id, summary: `Scheduled ${data.type.toLowerCase()} "${s.title}" of ${data.amount} ${data.currency} due ${fmtD(data.dueDate)}`, ip: ctx.ip });
    }
    await refreshScheduleStatus(tx, s.id);
    return s;
  });
}

export async function cancelSchedule(ctx, scheduleId) {
  requirePerm(ctx, "finance.manage");
  const s = await prisma.paymentSchedule.findFirst({ where: { id: scheduleId, orgId: ctx.orgId } });
  if (!s) throw new NotFoundError();
  const paid = await prisma.payment.count({ where: { scheduleId, status: "CONFIRMED" } });
  if (paid) throw new AppError("Refund the payments on this schedule before cancelling it.");
  await prisma.paymentSchedule.update({ where: { id: s.id }, data: { cancelledAt: new Date(), status: "CANCELLED" } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "schedule.cancel", entityType: "PaymentSchedule", entityId: s.id, projectId: s.projectId, summary: `Cancelled scheduled payment "${s.title}"`, ip: ctx.ip });
}

// ═════════════════════════ expenses ═════════════════════════
export async function saveExpense(ctx, data) {
  requirePerm(ctx, "expense.submit");
  if (data.projectId) await getAccessibleProject(ctx, data.projectId);
  const cat = await prisma.expenseCategory.findFirst({ where: { id: data.categoryId, orgId: ctx.orgId } });
  if (!cat) throw new NotFoundError("Category not found.");
  if (data.paidById) await assertMember(ctx, data.paidById);
  const payload = { projectId: data.projectId, categoryId: data.categoryId, title: data.title, description: data.description, amount: data.amount, currency: data.currency, date: data.date, vendor: data.vendor, paidById: data.paidById };

  if (data.id) {
    const e = await prisma.expense.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
    if (!e) throw new NotFoundError();
    if (e.status !== "PENDING") throw new AppError("Decided expenses cannot be edited.");
    if (e.submittedById !== ctx.userId && !hasPerm(ctx, "expense.approve")) throw new ForbiddenError();
    const updated = await prisma.expense.update({ where: { id: e.id }, data: payload });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "expense.update", entityType: "Expense", entityId: e.id, projectId: data.projectId, summary: `Edited pending expense "${data.title}"`, before: { amount: String(e.amount), currency: e.currency }, after: { amount: data.amount, currency: data.currency }, ip: ctx.ip });
    return updated;
  }

  // Configurable workflow: auto-approve below a threshold (in base currency)
  const threshold = Number(ctx.settings.expenseAutoApproveBelow || 0);
  let autoApprove = false;
  if (threshold > 0) {
    const conv = makeConverter(ctx.org.baseCurrency, await getRates(ctx.orgId));
    const inBase = conv.convert(data.amount, data.currency, ctx.org.baseCurrency);
    autoApprove = inBase !== null && inBase.lt(threshold);
  }
  const expense = await prisma.$transaction(async (tx) => {
    const e = await tx.expense.create({
      data: { ...payload, orgId: ctx.orgId, submittedById: ctx.userId, status: autoApprove ? "APPROVED" : "PENDING", decidedAt: autoApprove ? new Date() : null, decisionNote: autoApprove ? `Auto-approved: below ${threshold} ${ctx.org.baseCurrency}` : null },
    });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "expense.submit", entityType: "Expense", entityId: e.id, projectId: data.projectId, summary: `Submitted expense "${data.title}" ${data.amount} ${data.currency}${autoApprove ? " (auto-approved)" : ""}`, after: { amount: data.amount, currency: data.currency, status: e.status }, ip: ctx.ip });
    return e;
  });
  if (autoApprove) {
    if (expense.projectId) await checkProjectBudgetAlerts(ctx.orgId, expense.projectId, ctx.org.slug);
  } else {
    const approvers = await usersWithPermission(ctx.orgId, "expense.approve");
    await notify(prisma, { orgId: ctx.orgId, userIds: approvers, excludeUserId: ctx.userId, type: "EXPENSE", title: `Expense awaiting approval: ${data.title}`, body: `${data.amount} ${data.currency}`, link: `/o/${ctx.org.slug}/finance/expenses?status=PENDING` });
  }
  return expense;
}

export async function decideExpense(ctx, { expenseId, decision, note }) {
  requirePerm(ctx, "expense.approve");
  const e = await prisma.expense.findFirst({ where: { id: expenseId, orgId: ctx.orgId } });
  if (!e) throw new NotFoundError();
  if (e.status !== "PENDING") throw new AppError("This expense has already been decided.");
  if (e.submittedById === ctx.userId && ctx.role.key !== "OWNER") throw new ForbiddenError("You cannot approve your own expense.");
  if (decision === "REJECTED" && !note) throw new AppError("Give a reason when rejecting an expense.");
  await prisma.$transaction(async (tx) => {
    // Conditional update prevents double decisions under concurrency.
    const r = await tx.expense.updateMany({ where: { id: e.id, status: "PENDING" }, data: { status: decision, approvedById: ctx.userId, decidedAt: new Date(), decisionNote: note } });
    if (!r.count) throw new AppError("This expense has already been decided.");
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: `expense.${decision.toLowerCase()}`, entityType: "Expense", entityId: e.id, projectId: e.projectId, summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} expense "${e.title}" ${e.amount} ${e.currency}${note ? `: ${note}` : ""}`, before: { status: "PENDING" }, after: { status: decision }, ip: ctx.ip });
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: [e.submittedById], excludeUserId: ctx.userId, type: "EXPENSE", title: `Expense ${decision.toLowerCase()}: ${e.title}`, body: note, link: `/o/${ctx.org.slug}/finance/expenses` });
  if (decision === "APPROVED" && e.projectId) await checkProjectBudgetAlerts(ctx.orgId, e.projectId, ctx.org.slug);
}

export async function deleteExpense(ctx, expenseId) {
  const e = await prisma.expense.findFirst({ where: { id: expenseId, orgId: ctx.orgId } });
  if (!e) throw new NotFoundError();
  if (e.status !== "PENDING") throw new AppError("Only pending expenses can be withdrawn.");
  if (e.submittedById !== ctx.userId) throw new ForbiddenError();
  await prisma.expense.delete({ where: { id: e.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "expense.withdraw", entityType: "Expense", entityId: e.id, projectId: e.projectId, summary: `Withdrew pending expense "${e.title}"`, ip: ctx.ip });
}

// ═════════════════════════ financial intelligence ═════════════════════════
/** Financial figures for many projects at once (each in its own currency). */
export async function financialsForProjects(orgId, projects, rates) {
  const ids = projects.map((p) => p.id);
  if (!ids.length) return {};
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { baseCurrency: true } });
  rates = rates || (await getRates(orgId));
  const [invoices, payments, expenses] = await Promise.all([
    prisma.invoice.findMany({ where: { orgId, projectId: { in: ids } }, select: { id: true, projectId: true, total: true, taxTotal: true, status: true, currency: true } }),
    prisma.payment.findMany({ where: { orgId, projectId: { in: ids } }, select: { projectId: true, amount: true, status: true, invoiceId: true, currency: true } }),
    prisma.expense.findMany({ where: { orgId, projectId: { in: ids } }, select: { projectId: true, amount: true, status: true, currency: true } }),
  ]);
  const group = (rows) => rows.reduce((m, r) => ((m[r.projectId] ||= []).push(r), m), {});
  const gi = group(invoices), gp = group(payments), ge = group(expenses);
  const out = {};
  for (const p of projects) {
    out[p.id] = computeFinancials({
      currency: p.currency, baseCurrency: org.baseCurrency, rates,
      contractValue: p.contractValue, budget: p.budget, estimatedCost: p.estimatedCost,
      invoices: gi[p.id] || [], payments: gp[p.id] || [], expenses: ge[p.id] || [],
    });
  }
  return out;
}

export async function projectFinancials(ctx, projectId) {
  requirePerm(ctx, "finance.view");
  const project = await getAccessibleProject(ctx, projectId);
  const rates = await getRates(ctx.orgId);
  const fin = (await financialsForProjects(ctx.orgId, [project], rates))[project.id];
  return { project, fin };
}

/**
 * Create budget alerts for thresholds crossed since the last check, re-arm
 * thresholds that are no longer crossed (e.g. after a budget increase), and
 * flag "approaching deadline with insufficient remaining budget".
 */
export async function checkProjectBudgetAlerts(orgId, projectId, orgSlug) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { org: true } });
  if (!project || D(project.budget).lte(0) || project.archivedAt) return [];
  const settings = { ...(project.org.settings || {}) };
  const thresholds = settings.budgetThresholds || [50, 75, 90, 100];
  const fin = (await financialsForProjects(orgId, [project]))[project.id];
  const crossed = crossedThresholds({ actualCost: fin.actualCost, budget: project.budget, thresholds }).map((t) => `BUDGET_${t}`);
  const tasks = await prisma.task.findMany({ where: { projectId, archivedAt: null, parentId: null }, select: { status: { select: { category: true } } } });
  const progress = projectProgress({ tasks: tasks.map((t) => ({ category: t.status.category })) });
  if (deadlineBudgetRisk({ deadline: project.deadline, budget: project.budget, actualCost: fin.actualCost, progressPct: progress, warningDays: settings.deadlineWarningDays ?? 14, lowRemainingPct: settings.lowRemainingBudgetPct ?? 15 })) crossed.push("DEADLINE_BUDGET");
  const existing = await prisma.budgetAlert.findMany({ where: { projectId } });
  const existingKinds = existing.map((a) => a.kind);
  const fresh = crossed.filter((k) => !existingKinds.includes(k));
  const stale = existing.filter((a) => !crossed.includes(a.kind));
  if (stale.length) await prisma.budgetAlert.deleteMany({ where: { id: { in: stale.map((a) => a.id) } } });
  if (!fresh.length) return [];
  await prisma.budgetAlert.createMany({ data: fresh.map((kind) => ({ orgId, projectId, kind })), skipDuplicates: true });
  const recipients = new Set([project.managerId, ...(await usersWithPermission(orgId, "finance.manage"))].filter(Boolean));
  const slug = orgSlug || project.org.slug;
  // Most severe only, to avoid a burst of notifications
  const worst = fresh[fresh.length - 1];
  await notify(prisma, { orgId, userIds: [...recipients], type: "BUDGET", title: `${project.name}: ${budgetAlertLabel(worst)}`, body: `Approved expenses ${fin.actualCost} of ${fin.budget} ${project.currency} (${fin.budgetUtilization ?? 0}%)`, link: `/o/${slug}/projects/${projectId}/finance` });
  await writeAudit(prisma, { orgId, action: "budget.alert", entityType: "Project", entityId: projectId, projectId, summary: `Budget alert: ${fresh.map(budgetAlertLabel).join("; ")}` });
  return fresh;
}

/** Consolidated organization overview in the base currency. */
export async function orgFinancialOverview(ctx, { from, to, projectId } = {}) {
  requirePerm(ctx, "finance.view");
  const base = ctx.org.baseCurrency;
  const rates = await getRates(ctx.orgId);
  const conv = makeConverter(base, rates);
  const visible = await prisma.project.findMany({ where: projectScope(ctx, projectId ? { id: projectId } : {}), include: { client: true } });
  const pids = visible.map((p) => p.id);
  const projectFilter = projectId ? { projectId } : hasPerm(ctx, "project.view_all") ? {} : { projectId: { in: pids } };
  const dateRange = (field) => (from || to ? { [field]: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {});
  const [invoices, payments, expenses, schedules] = await Promise.all([
    prisma.invoice.findMany({ where: { orgId: ctx.orgId, ...projectFilter, status: { notIn: ["DRAFT", "CANCELLED"] }, ...dateRange("issueDate") }, include: { client: true } }),
    prisma.payment.findMany({ where: { orgId: ctx.orgId, ...projectFilter, status: "CONFIRMED", ...dateRange("receivedAt") }, include: { client: true } }),
    prisma.expense.findMany({ where: { orgId: ctx.orgId, ...projectFilter, ...dateRange("date") }, include: { category: true } }),
    prisma.paymentSchedule.findMany({ where: { orgId: ctx.orgId, ...projectFilter, cancelledAt: null }, include: { payments: { where: { status: "CONFIRMED" } }, project: { select: { name: true } } } }),
  ]);
  const c = (amt, cur) => conv.convert(amt, cur, base) ?? D(0);
  const months = monthBuckets(to || new Date(), 12);
  const monthly = Object.fromEntries(months.map((m) => [m, { month: m, invoiced: D(0), collected: D(0), expenses: D(0) }]));
  for (const i of invoices) { const k = monthKey(i.issueDate); if (monthly[k]) monthly[k].invoiced = monthly[k].invoiced.plus(c(i.total, i.currency)); }
  for (const p of payments) { const k = monthKey(p.receivedAt); if (monthly[k]) monthly[k].collected = monthly[k].collected.plus(c(p.amount, p.currency)); }
  const approved = expenses.filter((e) => e.status === "APPROVED");
  for (const e of approved) { const k = monthKey(e.date); if (monthly[k]) monthly[k].expenses = monthly[k].expenses.plus(c(e.amount, e.currency)); }

  const byCategory = {};
  for (const e of approved) byCategory[e.category.name] = (byCategory[e.category.name] || D(0)).plus(c(e.amount, e.currency));
  const byClient = {};
  for (const i of invoices) byClient[i.client.name] = (byClient[i.client.name] || D(0)).plus(c(i.total, i.currency));

  // Outstanding receivables: invoiced minus allocated confirmed payments
  const allInvoices = await prisma.invoice.findMany({ where: { orgId: ctx.orgId, ...projectFilter, status: { in: ["SENT", "PARTIALLY_PAID"] } }, include: { payments: { where: { status: "CONFIRMED" } }, client: true } });
  let outstanding = D(0), overdue = D(0);
  const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  for (const inv of allInvoices) {
    const bal = D(inv.total).minus(inv.payments.reduce((s, p) => s.plus(D(p.amount)), D(0)));
    if (bal.gt(0)) {
      outstanding = outstanding.plus(c(bal, inv.currency));
      if (inv.dueDate < today) overdue = overdue.plus(c(bal, inv.currency));
    }
  }
  const fins = await financialsForProjects(ctx.orgId, visible, rates);
  const projectRows = visible.map((p) => {
    const f = fins[p.id];
    const toBase = (v) => round2(c(v, p.currency)).toNumber();
    return { id: p.id, name: p.name, code: p.code, client: p.client?.name, currency: p.currency, ...f, base: { contractValue: toBase(f.contractValue), collected: toBase(f.collected), actualCost: toBase(f.actualCost), actualProfit: toBase(f.actualProfit), recognizedRevenue: toBase(f.recognizedRevenue), outstanding: toBase(f.outstanding) } };
  });
  const n = (d) => round2(d).toNumber();
  const scheduleRows = schedules.map((s) => ({ ...s, paid: s.payments.reduce((a, p) => a + Number(p.amount), 0), status: deriveScheduleStatus({ ...s, paid: s.payments.reduce((a, p) => a.plus(D(p.amount)), D(0)) }) }));
  return {
    base,
    rates,
    missingRates: [...conv.missing],
    totals: {
      invoiced: n(invoices.reduce((s, i) => s.plus(c(i.total, i.currency)), D(0))),
      collected: n(payments.reduce((s, p) => s.plus(c(p.amount, p.currency)), D(0))),
      expenses: n(approved.reduce((s, e) => s.plus(c(e.amount, e.currency)), D(0))),
      pendingExpenses: n(expenses.filter((e) => e.status === "PENDING").reduce((s, e) => s.plus(c(e.amount, e.currency)), D(0))),
      outstanding: n(outstanding),
      overdue: n(overdue),
      contractValue: n(projectRows.reduce((s, p) => s.plus(D(p.base.contractValue)), D(0))),
    },
    monthly: months.map((m) => ({ month: m, invoiced: n(monthly[m].invoiced), collected: n(monthly[m].collected), expenses: n(monthly[m].expenses), net: n(monthly[m].collected.minus(monthly[m].expenses)) })),
    byCategory: Object.entries(byCategory).map(([name, v]) => ({ name, value: n(v) })).sort((a, b) => b.value - a.value),
    byClient: Object.entries(byClient).map(([name, v]) => ({ name, value: n(v) })).sort((a, b) => b.value - a.value),
    projects: projectRows,
    schedules: scheduleRows,
  };
}
