import "server-only";
import { prisma } from "@/lib/db";
import { projectScope, hasPerm } from "@/lib/context";
import { deriveInvoiceStatus, deriveScheduleStatus } from "@/lib/calc/finance";
import { D } from "@/lib/calc/money";
import { memberOptions, projectOptions } from "@/lib/page";
import { serialize } from "@/lib/utils";

async function userMap(ids) {
  const list = await prisma.user.findMany({ where: { id: { in: [...new Set(ids.filter(Boolean))] } }, select: { id: true, name: true } });
  return Object.fromEntries(list.map((u) => [u.id, u]));
}

/** Project filter for finance records: all org records with project.view_all, otherwise only visible projects. */
async function financeProjectFilter(ctx, projectId) {
  if (projectId) return { projectId };
  if (hasPerm(ctx, "project.view_all")) return {};
  const ids = (await prisma.project.findMany({ where: projectScope(ctx), select: { id: true } })).map((p) => p.id);
  return { OR: [{ projectId: { in: ids } }, { projectId: null }] };
}

export async function loadInvoices(ctx, { projectId, clientId, status } = {}) {
  const where = { orgId: ctx.orgId, ...(await financeProjectFilter(ctx, projectId)), ...(clientId ? { clientId } : {}) };
  const list = await prisma.invoice.findMany({ where, include: { client: { select: { id: true, name: true } }, project: { select: { id: true, name: true } }, payments: { where: { status: "CONFIRMED" }, select: { amount: true } } }, orderBy: { issueDate: "desc" } });
  let rows = list.map((i) => {
    const paid = i.payments.reduce((s, p) => s.plus(D(p.amount)), D(0));
    const derivedStatus = deriveInvoiceStatus({ status: i.status, total: i.total, paid, dueDate: i.dueDate });
    return { ...i, paid: paid.toNumber(), balance: ["DRAFT", "CANCELLED"].includes(i.status) ? 0 : D(i.total).minus(paid).toNumber(), derivedStatus };
  });
  if (status) rows = rows.filter((r) => r.derivedStatus === status);
  return serialize(rows);
}

export async function loadPayments(ctx, { projectId, clientId, status } = {}) {
  const where = { orgId: ctx.orgId, ...(await financeProjectFilter(ctx, projectId)), ...(clientId ? { clientId } : {}), ...(status ? { status } : {}) };
  const list = await prisma.payment.findMany({ where, include: { client: { select: { name: true } }, project: { select: { name: true } }, invoice: { select: { id: true, number: true } }, schedule: { select: { title: true } } }, orderBy: { receivedAt: "desc" }, take: 500 });
  const users = await userMap(list.map((p) => p.recordedById));
  return serialize(list.map((p) => ({ ...p, recordedBy: users[p.recordedById] })));
}

export async function loadSchedules(ctx, { projectId } = {}) {
  const where = { orgId: ctx.orgId, ...(await financeProjectFilter(ctx, projectId)) };
  const list = await prisma.paymentSchedule.findMany({ where, include: { project: { select: { name: true } }, payments: { where: { status: "CONFIRMED" }, select: { amount: true } } }, orderBy: { dueDate: "asc" } });
  return serialize(list.map((s) => {
    const paid = s.payments.reduce((a, p) => a.plus(D(p.amount)), D(0));
    return { ...s, paid: paid.toNumber(), status: deriveScheduleStatus({ ...s, paid }) };
  }));
}

export async function loadExpenses(ctx, { projectId, status, categoryId, mine } = {}) {
  const where = { orgId: ctx.orgId, ...(await financeProjectFilter(ctx, projectId)), ...(status ? { status } : {}), ...(categoryId ? { categoryId } : {}) };
  // Without finance.view or expense.approve, a member only sees expenses they submitted.
  if (mine || (!hasPerm(ctx, "finance.view") && !hasPerm(ctx, "expense.approve"))) where.submittedById = ctx.userId;
  const list = await prisma.expense.findMany({ where, include: { category: true, project: { select: { name: true } }, _count: { select: { attachments: true } } }, orderBy: { date: "desc" }, take: 500 });
  const users = await userMap(list.flatMap((e) => [e.submittedById, e.approvedById]));
  return serialize(list.map((e) => ({ ...e, submittedBy: users[e.submittedById], approvedBy: users[e.approvedById] })));
}

/** Options for finance dialogs. */
export async function financeFormOpts(ctx, { projectId } = {}) {
  const pf = projectId ? { projectId } : {};
  const [clients, projects, members, categories, invoices, schedules] = await Promise.all([
    prisma.client.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    projectOptions(ctx),
    memberOptions(ctx),
    prisma.expenseCategory.findMany({ where: { orgId: ctx.orgId, archived: false }, orderBy: { name: "asc" } }),
    loadInvoices(ctx, { projectId }),
    loadSchedules(ctx, pf),
  ]);
  return {
    payment: {
      defaultCurrency: ctx.org.baseCurrency,
      clients: clients.map((c) => ({ value: c.id, label: c.name })),
      projects,
      invoices: invoices.filter((i) => ["SENT", "PARTIALLY_PAID", "OVERDUE"].includes(i.derivedStatus)).map((i) => ({ value: i.id, label: `${i.number} · ${i.client.name} · balance ${i.balance.toFixed(2)} ${i.currency}` })),
      schedules: schedules.filter((s) => ["PENDING", "PARTIALLY_PAID", "OVERDUE"].includes(s.status)).map((s) => ({ value: s.id, label: `${s.title} · ${s.project.name} · ${(Number(s.amount) - s.paid).toFixed(2)} ${s.currency} due` })),
    },
    expense: { categories: categories.map((c) => ({ value: c.id, label: c.name })), projects, members, defaultCurrency: ctx.org.baseCurrency },
  };
}

export function financePerms(ctx) {
  return { view: hasPerm(ctx, "finance.view"), manage: hasPerm(ctx, "finance.manage"), approve: hasPerm(ctx, "expense.approve"), submit: hasPerm(ctx, "expense.submit"), userId: ctx.userId, isOwner: ctx.role.key === "OWNER" };
}

export async function invoiceFormOptions(ctx) {
  const [clients, projects, milestones] = await Promise.all([
    prisma.client.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, orderBy: { name: "asc" } }),
    prisma.project.findMany({ where: projectScope(ctx, { archivedAt: null }), select: { id: true, name: true, code: true, clientId: true, currency: true }, orderBy: { name: "asc" } }),
    prisma.milestone.findMany({ where: { orgId: ctx.orgId }, select: { id: true, title: true, projectId: true } }),
  ]);
  return {
    clients: clients.map((c) => ({ value: c.id, label: c.name })),
    projects: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}`, clientId: p.clientId, currency: p.currency })),
    milestones: milestones.map((m) => ({ value: m.id, label: m.title, projectId: m.projectId })),
  };
}

