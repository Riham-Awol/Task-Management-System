import { prisma } from "@/lib/db";
import { requirePerm, hasPerm, projectScope, taskScope } from "@/lib/context";
import { ForbiddenError } from "@/lib/errors";
import { computeProjectHealth, projectProgress } from "@/lib/calc/health";
import { isOverdue, daysOverdue, daysUntil, startOfDayUTC, milestoneProgress } from "@/lib/calc/tasks";
import { employeeMetrics } from "@/lib/calc/performance";
import { financialsForProjects, orgFinancialOverview } from "@/server/finance";
import { getRates } from "@/server/org";
import { deriveInvoiceStatus } from "@/lib/calc/finance";
import { D } from "@/lib/calc/money";
import { ACTIVE_PROJECT_STATUSES } from "@/lib/constants";

const DAY = 86400000;
const todayStart = () => new Date(startOfDayUTC(new Date()));

/**
 * Projects visible to ctx with computed progress, task counts, health (with
 * reasons) and — when permitted — financials. This is the single source used
 * by the project list, dashboards, executive view and reports.
 */
export async function projectsOverview(ctx, { projectId, includeArchived = false, status } = {}) {
  const where = projectScope(ctx, { ...(includeArchived ? {} : { archivedAt: null }), ...(projectId ? { id: projectId } : {}), ...(status ? { status } : {}) });
  const projects = await prisma.project.findMany({
    where,
    include: {
      client: { select: { id: true, name: true } },
      manager: { select: { id: true, name: true, avatarColor: true } },
      members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } },
      milestones: { select: { id: true, title: true, deadline: true, approvalStatus: true } },
    },
    orderBy: [{ deadline: { sort: "asc", nulls: "last" } }],
  });
  const ids = projects.map((p) => p.id);
  const tasks = ids.length
    ? await prisma.task.findMany({ where: { projectId: { in: ids }, archivedAt: null }, select: { projectId: true, dueDate: true, parentId: true, status: { select: { category: true } }, _count: { select: { assignees: true } } } })
    : [];
  const byProject = {};
  for (const t of tasks) (byProject[t.projectId] ||= []).push(t);
  const canFinance = hasPerm(ctx, "finance.view");
  const fins = await financialsForProjects(ctx.orgId, projects);
  const now = new Date();
  return projects.map((p) => {
    const pt = byProject[p.id] || [];
    const cats = pt.map((t) => ({ category: t.status.category }));
    const counts = {
      total: pt.length,
      done: pt.filter((t) => t.status.category === "DONE").length,
      open: pt.filter((t) => !["DONE", "CANCELLED"].includes(t.status.category)).length,
      overdue: pt.filter((t) => isOverdue({ dueDate: t.dueDate, category: t.status.category }, now)).length,
      unassigned: pt.filter((t) => t._count.assignees === 0 && !["DONE", "CANCELLED"].includes(t.status.category)).length,
    };
    const progress = projectProgress({ tasks: cats, milestones: p.milestones });
    const fin = fins[p.id];
    const health = computeProjectHealth({
      status: p.status, startDate: p.startDate, deadline: p.deadline, now, progress, tasks: counts,
      milestones: p.milestones, budget: p.budget, actualCost: fin.actualCost, lastActivityAt: p.lastActivityAt, settings: ctx.settings,
    });
    if (!canFinance) health.reasons = health.reasons.map((r) => (["OVER_BUDGET", "BUDGET_BURN"].includes(r.code) ? { ...r, message: "Budget utilization requires attention." } : r));
    let paymentStatus = "N/A";
    if (fin.totalInvoiced > 0) paymentStatus = fin.outstanding <= 0 ? "Paid" : fin.collected > 0 ? "Partially paid" : "Unpaid";
    else if (fin.collected > 0) paymentStatus = "Deposit received";
    return {
      ...p,
      contractValue: String(p.contractValue), budget: String(p.budget), estimatedCost: String(p.estimatedCost),
      progress, counts, health: health.health, healthReasons: health.reasons,
      fin: canFinance ? fin : null,
      budgetUtilization: canFinance ? fin.budgetUtilization : null,
      paymentStatus: canFinance ? paymentStatus : null,
      milestonesPending: p.milestones.filter((m) => ["SUBMITTED", "AWAITING_CLIENT"].includes(m.approvalStatus)).length,
    };
  });
}

// ═════════════════════════ main dashboard ═════════════════════════
export async function dashboardData(ctx, { from, to, projectId } = {}) {
  const projects = await projectsOverview(ctx, { projectId });
  const tWhere = taskScope(ctx, { archivedAt: null, ...(projectId ? { projectId } : {}) });
  const tasks = await prisma.task.findMany({ where: tWhere, select: { id: true, dueDate: true, completedAt: true, createdAt: true, estimatedHours: true, status: { select: { category: true } }, assignees: { select: { userId: true } } } });
  const now = new Date();
  const inRange = (d) => d && (!from || d >= from) && (!to || d <= to);
  const done = tasks.filter((t) => t.status.category === "DONE");
  const overdue = tasks.filter((t) => isOverdue({ dueDate: t.dueDate, category: t.status.category }, now));
  const upcomingMilestones = await prisma.milestone.findMany({
    where: { orgId: ctx.orgId, project: projectScope(ctx, { archivedAt: null, ...(projectId ? { id: projectId } : {}) }), approvalStatus: { not: "APPROVED" }, deadline: { gte: todayStart(), lte: new Date(Date.now() + 30 * DAY) } },
    include: { project: { select: { id: true, name: true } } },
    orderBy: { deadline: "asc" },
    take: 8,
  });

  // Task completion trend: last 12 weeks (or range)
  const weeks = [];
  const end = to || now;
  for (let i = 11; i >= 0; i--) {
    const s = new Date(startOfDayUTC(end) - (i + 1) * 7 * DAY + DAY);
    const e = new Date(s.getTime() + 7 * DAY);
    weeks.push({ week: s.toISOString().slice(5, 10), created: tasks.filter((t) => t.createdAt >= s && t.createdAt < e).length, completed: done.filter((t) => t.completedAt && t.completedAt >= s && t.completedAt < e).length });
  }

  // Workload per member
  const members = await prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false } }, include: { user: { select: { id: true, name: true } } } });
  const workload = members
    .map((m) => {
      const open = tasks.filter((t) => !["DONE", "CANCELLED"].includes(t.status.category) && t.assignees.some((a) => a.userId === m.userId));
      const hours = open.reduce((s, t) => s + Number(t.estimatedHours || 0), 0);
      const od = open.filter((t) => isOverdue({ dueDate: t.dueDate, category: t.status.category }, now)).length;
      return { userId: m.userId, name: m.user.name, open: open.length, overdue: od, openNotOverdue: open.length - od, hours: Math.round(hours * 10) / 10, capacity: m.weeklyCapacityHours };
    })
    .filter((w) => w.open > 0 || hasPerm(ctx, "performance.view_all"))
    .sort((a, b) => b.open - a.open)
    .slice(0, 15);

  const statusDist = {};
  for (const p of projects) statusDist[p.status] = (statusDist[p.status] || 0) + 1;

  let finance = null;
  if (hasPerm(ctx, "finance.view")) {
    const ov = await orgFinancialOverview(ctx, { from, to, projectId });
    const profit = ov.projects.reduce((s, p) => s.plus(D(p.base.actualProfit)), D(0)).toNumber();
    const recognized = ov.projects.reduce((s, p) => s.plus(D(p.base.recognizedRevenue)), D(0)).toNumber();
    finance = { ...ov, profit, margin: recognized ? Math.round((profit / recognized) * 1000) / 10 : null };
  }

  const myTasks = await prisma.task.findMany({
    where: taskScope(ctx, { archivedAt: null, assignees: { some: { userId: ctx.userId } }, status: { category: { notIn: ["DONE", "CANCELLED"] } } }),
    include: { status: true, project: { select: { name: true, code: true } } },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }],
    take: 8,
  });

  return {
    kpis: {
      activeProjects: projects.filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status)).length,
      completedProjects: projects.filter((p) => ["COMPLETED", "DELIVERED"].includes(p.status)).length,
      totalTasks: tasks.length,
      openTasks: tasks.filter((t) => !["DONE", "CANCELLED"].includes(t.status.category)).length,
      completedTasks: from || to ? done.filter((t) => inRange(t.completedAt)).length : done.length,
      overdueTasks: overdue.length,
      upcomingMilestones: upcomingMilestones.length,
      atRisk: projects.filter((p) => ["AT_RISK", "DELAYED"].includes(p.health)).length,
    },
    projectProgress: projects.filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status)).slice(0, 12).map((p) => ({ id: p.id, name: p.name, progress: p.progress, health: p.health })),
    statusDistribution: Object.entries(statusDist).map(([status, count]) => ({ status, count })),
    taskTrend: weeks,
    workload,
    upcomingMilestones,
    myTasks,
    finance,
  };
}

// ═════════════════════════ executive ═════════════════════════
export async function executiveData(ctx, filters = {}) {
  requirePerm(ctx, "executive.view");
  const all = await projectsOverview(ctx);
  let projects = all;
  if (filters.health) projects = projects.filter((p) => p.health === filters.health);
  if (filters.managerId) projects = projects.filter((p) => p.managerId === filters.managerId);
  if (filters.clientId) projects = projects.filter((p) => p.clientId === filters.clientId);
  if (filters.status) projects = projects.filter((p) => p.status === filters.status);
  const now = new Date();
  const tasks = await prisma.task.findMany({ where: taskScope(ctx, { archivedAt: null }), select: { dueDate: true, status: { select: { category: true } }, _count: { select: { assignees: true } } } });
  const open = tasks.filter((t) => !["DONE", "CANCELLED"].includes(t.status.category));
  const pendingApprovals = await prisma.milestone.count({ where: { orgId: ctx.orgId, project: projectScope(ctx), approvalStatus: { in: ["SUBMITTED", "AWAITING_CLIENT"] } } });
  const workload = (await dashboardData(ctx)).workload;
  return {
    overview: {
      active: all.filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status)).length,
      completed: all.filter((p) => ["COMPLETED", "DELIVERED"].includes(p.status)).length,
      delayed: all.filter((p) => p.health === "DELAYED").length,
      atRisk: all.filter((p) => p.health === "AT_RISK").length,
      onHold: all.filter((p) => p.status === "ON_HOLD").length,
      assignedTasks: tasks.filter((t) => t._count.assignees > 0).length,
      completedTasks: tasks.filter((t) => t.status.category === "DONE").length,
      pendingTasks: open.length,
      overdueTasks: open.filter((t) => isOverdue({ dueDate: t.dueDate, category: t.status.category }, now)).length,
      upcomingDeadlines: open.filter((t) => { const d = daysUntil(t.dueDate, now); return d !== null && d >= 0 && d <= 7; }).length,
      milestonesAwaitingApproval: pendingApprovals,
      needingAttention: all.filter((p) => ["AT_RISK", "DELAYED"].includes(p.health)).length,
    },
    healthCounts: ["HEALTHY", "AT_RISK", "DELAYED", "ON_HOLD", "COMPLETED"].map((h) => ({ health: h, count: all.filter((p) => p.health === h).length })),
    projects,
    workload,
  };
}

export async function attentionCenter(ctx) {
  requirePerm(ctx, "executive.view");
  const now = new Date();
  const today = todayStart();
  const scope = projectScope(ctx, { archivedAt: null });
  const slug = ctx.org.slug;
  const [overdueTasks, missedMilestones, unassigned, idleProjects, clientWaits, deliverableWaits] = await Promise.all([
    prisma.task.findMany({ where: { orgId: ctx.orgId, archivedAt: null, project: scope, dueDate: { lt: today }, status: { category: { notIn: ["DONE", "CANCELLED"] } } }, include: { project: { select: { name: true, code: true } }, assignees: { include: { user: { select: { name: true } } } }, delays: { orderBy: { createdAt: "desc" }, take: 1 } }, orderBy: { dueDate: "asc" }, take: 100 }),
    prisma.milestone.findMany({ where: { orgId: ctx.orgId, project: scope, deadline: { lt: today }, approvalStatus: { not: "APPROVED" } }, include: { project: { select: { id: true, name: true } } }, orderBy: { deadline: "asc" }, take: 50 }),
    prisma.task.findMany({ where: { orgId: ctx.orgId, archivedAt: null, project: scope, assignees: { none: {} }, status: { category: { notIn: ["DONE", "CANCELLED"] } } }, include: { project: { select: { name: true, code: true } } }, orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }], take: 50 }),
    prisma.project.findMany({ where: { ...scope, status: { in: ACTIVE_PROJECT_STATUSES }, lastActivityAt: { lt: new Date(now - ctx.settings.inactivityDays * DAY) } }, select: { id: true, name: true, lastActivityAt: true } }),
    prisma.milestone.findMany({ where: { orgId: ctx.orgId, project: scope, approvalStatus: "AWAITING_CLIENT" }, include: { project: { select: { id: true, name: true } } } }),
    prisma.deliverable.findMany({ where: { project: scope, status: "SUBMITTED" }, include: { project: { select: { id: true, name: true } } } }),
  ]);
  const items = {
    overdueTasks: overdueTasks.map((t) => ({ id: t.id, title: t.title, project: t.project.name, code: `${t.project.code}-${t.number}`, daysOverdue: daysOverdue({ dueDate: t.dueDate, category: "TODO" }, now), assignees: t.assignees.map((a) => a.user.name), delay: t.delays[0]?.category || null, href: `/o/${slug}/tasks/${t.id}` })),
    missedMilestones: missedMilestones.map((m) => ({ id: m.id, title: m.title, project: m.project.name, deadline: m.deadline, status: m.approvalStatus, href: `/o/${slug}/projects/${m.project.id}/milestones` })),
    unassignedTasks: unassigned.map((t) => ({ id: t.id, title: t.title, project: t.project.name, dueDate: t.dueDate, href: `/o/${slug}/tasks/${t.id}` })),
    idleProjects: idleProjects.map((p) => ({ id: p.id, name: p.name, days: Math.round((now - p.lastActivityAt) / DAY), href: `/o/${slug}/projects/${p.id}/activity` })),
    clientApprovals: [
      ...clientWaits.map((m) => ({ id: m.id, kind: "Milestone", title: m.title, project: m.project.name, href: `/o/${slug}/projects/${m.project.id}/milestones` })),
      ...deliverableWaits.map((d) => ({ id: d.id, kind: "Deliverable", title: d.title, project: d.project.name, href: `/o/${slug}/projects/${d.project.id}/milestones` })),
    ],
    overBudget: [],
    unpaidInvoices: [],
    pendingExpenses: [],
  };
  if (hasPerm(ctx, "finance.view")) {
    const projects = await projectsOverview(ctx);
    items.overBudget = projects.filter((p) => p.fin && p.fin.budgetUtilization !== null && p.fin.budgetUtilization > 100).map((p) => ({ id: p.id, name: p.name, utilization: p.fin.budgetUtilization, actualCost: p.fin.actualCost, budget: p.fin.budget, currency: p.currency, href: `/o/${slug}/projects/${p.id}/finance` }));
    const invoices = await prisma.invoice.findMany({ where: { orgId: ctx.orgId, status: { in: ["SENT", "PARTIALLY_PAID"] } }, include: { client: true, payments: { where: { status: "CONFIRMED" } } }, orderBy: { dueDate: "asc" } });
    items.unpaidInvoices = invoices.map((i) => {
      const paid = i.payments.reduce((s, p) => s.plus(D(p.amount)), D(0));
      return { id: i.id, number: i.number, client: i.client.name, balance: D(i.total).minus(paid).toNumber(), currency: i.currency, dueDate: i.dueDate, status: deriveInvoiceStatus({ status: i.status, total: i.total, paid, dueDate: i.dueDate }), href: `/o/${slug}/finance/invoices/${i.id}` };
    }).filter((i) => i.balance > 0);
  }
  if (hasPerm(ctx, "expense.approve") || hasPerm(ctx, "finance.view")) {
    const exps = await prisma.expense.findMany({ where: { orgId: ctx.orgId, status: "PENDING" }, include: { project: { select: { name: true } }, category: true }, orderBy: { createdAt: "asc" } });
    items.pendingExpenses = exps.map((e) => ({ id: e.id, title: e.title, amount: Number(e.amount), currency: e.currency, project: e.project?.name || "—", category: e.category.name, submittedAt: e.createdAt, href: `/o/${slug}/finance/expenses?status=PENDING` }));
  }
  return items;
}

// ═════════════════════════ performance ═════════════════════════
/**
 * Objective employee metrics. Managers with performance.view_all see everyone;
 * everyone else only sees themselves.
 */
export async function performanceData(ctx, f = {}) {
  const all = hasPerm(ctx, "performance.view_all");
  if (f.userId && f.userId !== ctx.userId && !all) throw new ForbiddenError();
  const memberWhere = { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false } };
  if (!all) memberWhere.userId = ctx.userId;
  else if (f.userId) memberWhere.userId = f.userId;
  if (f.departmentId) memberWhere.departmentId = f.departmentId;
  const members = await prisma.membership.findMany({ where: memberWhere, include: { user: { select: { id: true, name: true, email: true, avatarColor: true } }, department: true }, orderBy: { user: { name: "asc" } } });
  const userIds = members.map((m) => m.userId);
  const taskWhere = { orgId: ctx.orgId, archivedAt: null, assignees: { some: { userId: { in: userIds } } } };
  if (f.projectId) taskWhere.projectId = f.projectId;
  if (f.priority) taskWhere.priority = f.priority;
  if (f.from || f.to) {
    const r = { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) };
    taskWhere.OR = [{ dueDate: r }, { completedAt: r }, { createdAt: r }];
  }
  const tasks = await prisma.task.findMany({
    where: taskWhere,
    select: {
      id: true, title: true, number: true, dueDate: true, originalDueDate: true, startDate: true, createdAt: true, completedAt: true, estimatedHours: true, reviewStatus: true, reopenCount: true, priority: true,
      project: { select: { id: true, name: true, code: true } },
      status: { select: { name: true, category: true } },
      assignees: { select: { userId: true, assignedAt: true } },
      delays: { select: { category: true, explanation: true, createdAt: true } },
      dependencies: { select: { dependsOn: { select: { status: { select: { category: true } }, completedAt: true } } } },
    },
  });
  const timeWhere = { orgId: ctx.orgId, userId: { in: userIds }, endedAt: { not: null } };
  if (f.projectId) timeWhere.projectId = f.projectId;
  if (f.from || f.to) timeWhere.startedAt = { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) };
  const time = await prisma.timeEntry.groupBy({ by: ["userId"], where: timeWhere, _sum: { minutes: true } });
  const minutesBy = Object.fromEntries(time.map((t) => [t.userId, t._sum.minutes || 0]));
  const now = new Date();

  const enrich = (t, userId) => {
    const a = t.assignees.find((x) => x.userId === userId);
    const blocked = t.dependencies.some((d) => !["DONE", "CANCELLED"].includes(d.dependsOn.status.category) || (d.dependsOn.completedAt && t.dueDate && d.dependsOn.completedAt > t.dueDate));
    return { ...t, category: t.status.category, assignedAt: a?.assignedAt, blockedByDependency: blocked };
  };
  const rows = members.map((m) => {
    const mine = tasks.filter((t) => t.assignees.some((a) => a.userId === m.userId)).map((t) => enrich(t, m.userId));
    return { userId: m.userId, name: m.user.name, email: m.user.email, avatarColor: m.user.avatarColor, department: m.department?.name || null, capacity: m.weeklyCapacityHours, metrics: employeeMetrics({ tasks: mine, minutes: minutesBy[m.userId] || 0, capacityHours: m.weeklyCapacityHours, now }), tasks: mine };
  });
  return { rows, canViewAll: all };
}

/** Full accountability history of one task. */
export async function taskAccountability(ctx, taskId) {
  const task = await prisma.task.findFirst({
    where: taskScope(ctx, { id: taskId }),
    include: { history: { orderBy: { createdAt: "asc" } }, delays: { orderBy: { createdAt: "asc" } } },
  });
  if (!task) return null;
  const ids = new Set();
  for (const h of task.history) { if (h.actorId) ids.add(h.actorId); h.fromAssigneeIds.forEach((i) => ids.add(i)); h.toAssigneeIds.forEach((i) => ids.add(i)); }
  for (const d of task.delays) ids.add(d.userId);
  [task.completedById, task.reviewerId].filter(Boolean).forEach((i) => ids.add(i));
  const users = await prisma.user.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } });
  return { task, users: Object.fromEntries(users.map((u) => [u.id, u.name])) };
}

export { milestoneProgress, getRates };
