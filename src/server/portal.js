import "server-only";
import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { projectScope, getAccessibleProject } from "@/lib/context";
import { milestoneProgress } from "@/lib/calc/tasks";
import { deriveInvoiceStatus } from "@/lib/calc/finance";
import { D } from "@/lib/calc/money";

/**
 * Client-portal read models. Every query is built from projectScope(ctx), which for a
 * client context only matches the client's own projects with the portal enabled, and
 * every function selects an explicit allow-list of fields so internal data (budgets,
 * costs, internal comments, team workload, expenses, audit) never reaches the portal.
 */
function requireClient(ctx) {
  if (!ctx.isClient) throw new ForbiddenError();
}

const PROJECT_FIELDS = { id: true, name: true, code: true, description: true, status: true, startDate: true, deadline: true, currency: true, manager: { select: { name: true, email: true } } };

async function progressFor(projectIds) {
  if (!projectIds.length) return {};
  const rows = await prisma.task.findMany({ where: { projectId: { in: projectIds }, archivedAt: null, parentId: null }, select: { projectId: true, status: { select: { category: true } } } });
  const out = Object.fromEntries(projectIds.map((id) => [id, { total: 0, done: 0 }]));
  for (const r of rows) {
    if (r.status.category === "CANCELLED") continue;
    out[r.projectId].total++;
    if (r.status.category === "DONE") out[r.projectId].done++;
  }
  for (const id of projectIds) out[id].pct = out[id].total ? Math.round((out[id].done / out[id].total) * 100) : 0;
  return out;
}

export async function portalProjects(ctx) {
  requireClient(ctx);
  const projects = await prisma.project.findMany({ where: projectScope(ctx, { archivedAt: null }), select: PROJECT_FIELDS, orderBy: { createdAt: "desc" } });
  const ids = projects.map((p) => p.id);
  const [progress, awaitingMs, awaitingDel] = await Promise.all([
    progressFor(ids),
    prisma.milestone.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, approvalStatus: "AWAITING_CLIENT" }, _count: true }),
    prisma.deliverable.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, clientVisible: true, status: "SUBMITTED" }, _count: true }),
  ]);
  const count = (rows, id) => rows.find((r) => r.projectId === id)?._count || 0;
  return projects.map((p) => ({ ...p, progress: progress[p.id], awaiting: count(awaitingMs, p.id) + count(awaitingDel, p.id) }));
}

export async function portalProject(ctx, projectId) {
  requireClient(ctx);
  await getAccessibleProject(ctx, projectId); // throws NotFound when not shared with this client
  const [project, progress, milestones, deliverables, documents, messages, updates] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId }, select: PROJECT_FIELDS }),
    progressFor([projectId]),
    prisma.milestone.findMany({
      where: { projectId, approvalStatus: { not: "DRAFT" } },
      select: { id: true, title: true, description: true, deadline: true, approvalStatus: true, approvedAt: true, progressMode: true, manualProgress: true, tasks: { where: { archivedAt: null }, select: { status: { select: { category: true } } } } },
      orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { order: "asc" }],
    }),
    prisma.deliverable.findMany({
      where: { projectId, clientVisible: true },
      select: { id: true, title: true, description: true, status: true, submittedAt: true, reviewedAt: true, feedback: true, milestone: { select: { title: true } }, attachments: { where: { clientVisible: true }, select: { id: true, filename: true, size: true, mimeType: true, category: true, createdAt: true, uploadedBy: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.attachment.findMany({ where: { projectId, clientVisible: true, deliverableId: null }, select: { id: true, filename: true, size: true, mimeType: true, category: true, folder: true, description: true, createdAt: true, uploadedBy: { select: { name: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.comment.findMany({ where: { projectId, isInternal: false }, select: { id: true, body: true, createdAt: true, authorId: true, isInternal: true, author: { select: { name: true, avatarColor: true } } }, orderBy: { createdAt: "asc" }, take: 300 }),
    // Only updates the team explicitly shared; author shown by name only.
    prisma.projectStatusUpdate.findMany({ where: { projectId, sharedWithClient: true }, select: { id: true, state: true, summary: true, highlights: true, blockers: true, nextSteps: true, createdAt: true, author: { select: { name: true, avatarColor: true } } }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  return {
    project,
    progress: progress[projectId],
    milestones: milestones.map(({ tasks, ...m }) => ({ ...m, progress: milestoneProgress({ ...m, tasks: tasks.map((t) => ({ category: t.status.category })) }) })),
    deliverables,
    documents,
    messages,
    updates,
  };
}

/** Issued invoices for the client's account; invoices tied to a non-shared project are hidden. */
export async function portalInvoices(ctx) {
  requireClient(ctx);
  if (!ctx.clientId) return { invoices: [], payments: [] };
  const shared = (await prisma.project.findMany({ where: projectScope(ctx), select: { id: true } })).map((p) => p.id);
  const visible = { OR: [{ projectId: null }, { projectId: { in: shared } }] };
  const [invoices, payments] = await Promise.all([
    prisma.invoice.findMany({
      where: { orgId: ctx.orgId, clientId: ctx.clientId, status: { not: "DRAFT" }, ...visible },
      select: { id: true, number: true, currency: true, issueDate: true, dueDate: true, status: true, total: true, project: { select: { name: true } }, payments: { where: { status: "CONFIRMED" }, select: { amount: true } } },
      orderBy: { issueDate: "desc" },
    }),
    prisma.payment.findMany({
      where: { orgId: ctx.orgId, clientId: ctx.clientId, status: { in: ["CONFIRMED", "REFUNDED"] }, ...visible },
      select: { id: true, amount: true, currency: true, receivedAt: true, method: true, reference: true, status: true, invoice: { select: { number: true } }, project: { select: { name: true } } },
      orderBy: { receivedAt: "desc" },
    }),
  ]);
  return {
    invoices: invoices.map(({ payments: ps, ...i }) => {
      const paid = ps.reduce((s, p) => s.plus(D(p.amount)), D(0));
      return { ...i, paid: paid.toFixed(2), balance: D(i.total).minus(paid).toFixed(2), derivedStatus: deriveInvoiceStatus({ status: i.status, total: i.total, paid, dueDate: i.dueDate }) };
    }),
    payments,
  };
}
