import { prisma } from "@/lib/db";
import { requirePerm, hasPerm, projectScope, taskScope } from "@/lib/context";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { projectsOverview, performanceData } from "@/server/analytics";
import { orgFinancialOverview } from "@/server/finance";
import { milestonesWithProgress } from "@/server/milestones";
import { HEALTH, PROJECT_STATUSES, MILESTONE_STATUSES, SCHEDULE_STATUSES, INVOICE_STATUSES } from "@/lib/constants";
import { isOverdue, daysOverdue } from "@/lib/calc/tasks";
import { deriveInvoiceStatus } from "@/lib/calc/finance";
import { D } from "@/lib/calc/money";
import { workloadBand } from "@/lib/calc/performance";
import { availableCapacity, daysOffInRange, toDay, addDays } from "@/lib/calc/availability";

const d = (x) => (x ? new Date(x).toISOString().slice(0, 10) : "");
const pct = (x) => (x === null || x === undefined ? "—" : `${x}%`);
const DAY = 86400000;

/**
 * Management reports. Each returns { title, subtitle, columns:[{key,label,type}], rows, summary:[{label,value}] }.
 * Every report reads live database records through permission-scoped queries.
 */
export const REPORTS = {
  "weekly-progress": { title: "Weekly Project Progress Report", perm: "report.view" },
  "monthly-performance": { title: "Monthly Project Performance Report", perm: "report.view" },
  "task-accountability": { title: "Employee Task Accountability Report", perm: "performance.view_all" },
  "budget-expense": { title: "Project Budget and Expense Report", perm: "report.financial" },
  profitability: { title: "Project Profitability Report", perm: "report.financial" },
  "outstanding-payments": { title: "Outstanding Payments Report", perm: "report.financial" },
  "milestone-completion": { title: "Milestone Completion Report", perm: "report.view" },
  "delayed-projects": { title: "Delayed Projects Report", perm: "report.view" },
  "team-workload": { title: "Team Workload Report", perm: "report.view" },
  "executive-summary": { title: "Management Executive Summary", perm: "executive.view" },
};

export function availableReports(ctx) {
  return Object.entries(REPORTS).filter(([, r]) => hasPerm(ctx, r.perm)).map(([key, r]) => ({ key, ...r }));
}

export async function generateReport(ctx, key, filters = {}) {
  const def = REPORTS[key];
  if (!def) throw new NotFoundError("Unknown report.");
  if (!hasPerm(ctx, def.perm)) throw new ForbiddenError();
  const now = new Date();
  const from = filters.from || (key === "weekly-progress" ? new Date(now - 7 * DAY) : key === "monthly-performance" ? new Date(now - 30 * DAY) : null);
  const to = filters.to || now;
  const range = `${from ? d(from) : "All time"} → ${d(to)}`;
  const base = { title: def.title, subtitle: `${ctx.org.name} · ${range}`, generatedAt: now.toISOString(), summary: [] };
  const f = { ...filters, from, to };
  const out = await builders[key](ctx, f, now);
  return { ...base, ...out };
}

const builders = {
  async "weekly-progress"(ctx, f) {
    const projects = (await projectsOverview(ctx, { projectId: f.projectId })).filter((p) => !["CANCELLED"].includes(p.status));
    const ids = projects.map((p) => p.id);
    const completed = await prisma.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, completedAt: { gte: f.from, lte: f.to }, status: { category: "DONE" } }, _count: true });
    const created = await prisma.task.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, createdAt: { gte: f.from, lte: f.to } }, _count: true });
    const minutes = await prisma.timeEntry.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, startedAt: { gte: f.from, lte: f.to }, endedAt: { not: null } }, _sum: { minutes: true } });
    const m = (arr, id, k = "_count") => arr.find((x) => x.projectId === id)?.[k] ?? 0;
    const rows = projects.map((p) => ({ project: `${p.code} ${p.name}`, status: PROJECT_STATUSES[p.status], health: HEALTH[p.health].label, progress: pct(p.progress), completed: m(completed, p.id), created: m(created, p.id), overdue: p.counts.overdue, hours: Math.round(((minutes.find((x) => x.projectId === p.id)?._sum.minutes) || 0) / 6) / 10, deadline: d(p.deadline) }));
    return {
      columns: [col("project", "Project"), col("status", "Status"), col("health", "Health"), col("progress", "Progress"), col("completed", "Tasks completed", "number"), col("created", "Tasks created", "number"), col("overdue", "Overdue", "number"), col("hours", "Hours logged", "number"), col("deadline", "Deadline")],
      rows,
      summary: [{ label: "Projects", value: rows.length }, { label: "Tasks completed", value: sumBy(rows, "completed") }, { label: "Tasks created", value: sumBy(rows, "created") }, { label: "Hours logged", value: Math.round(sumBy(rows, "hours") * 10) / 10 }, { label: "Overdue tasks", value: sumBy(rows, "overdue") }],
    };
  },

  async "monthly-performance"(ctx, f) {
    const projects = await projectsOverview(ctx, { projectId: f.projectId });
    const ids = projects.map((p) => p.id);
    const tasks = await prisma.task.findMany({ where: { projectId: { in: ids }, archivedAt: null, completedAt: { gte: f.from, lte: f.to } }, select: { projectId: true, completedAt: true, dueDate: true } });
    const ms = await prisma.milestone.groupBy({ by: ["projectId"], where: { projectId: { in: ids }, approvedAt: { gte: f.from, lte: f.to } }, _count: true });
    const rows = projects.map((p) => {
      const done = tasks.filter((t) => t.projectId === p.id);
      const late = done.filter((t) => t.dueDate && t.completedAt.toISOString().slice(0, 10) > t.dueDate.toISOString().slice(0, 10)).length;
      return { project: `${p.code} ${p.name}`, health: HEALTH[p.health].label, progress: pct(p.progress), completed: done.length, onTime: done.length - late, late, milestones: ms.find((x) => x.projectId === p.id)?._count || 0, budget: p.fin ? pct(p.fin.budgetUtilization) : "—", reasons: p.healthReasons.map((r) => r.message).join(" ") };
    });
    return {
      columns: [col("project", "Project"), col("health", "Health"), col("progress", "Progress"), col("completed", "Completed", "number"), col("onTime", "On time", "number"), col("late", "Late", "number"), col("milestones", "Milestones approved", "number"), col("budget", "Budget used"), col("reasons", "Health notes")],
      rows,
      summary: [{ label: "Tasks completed", value: sumBy(rows, "completed") }, { label: "Completed on time", value: sumBy(rows, "onTime") }, { label: "Completed late", value: sumBy(rows, "late") }, { label: "Milestones approved", value: sumBy(rows, "milestones") }],
    };
  },

  async "task-accountability"(ctx, f) {
    const data = await performanceData(ctx, f);
    const rows = data.rows.map((r) => ({ employee: r.name, department: r.department || "—", assigned: r.metrics.assigned, completed: r.metrics.completed, onTime: r.metrics.completedOnTime, late: r.metrics.completedLate, lateExcused: r.metrics.completedLateExcused, overdue: r.metrics.overdue, awaitingReview: r.metrics.awaitingReview, reopened: r.metrics.reopened, avgDays: r.metrics.avgCompletionDays ?? "—", hours: r.metrics.hoursLogged }));
    return {
      columns: [col("employee", "Employee"), col("department", "Department"), col("assigned", "Assigned", "number"), col("completed", "Completed", "number"), col("onTime", "On time", "number"), col("late", "Late", "number"), col("lateExcused", "Late (excused)", "number"), col("overdue", "Overdue now", "number"), col("awaitingReview", "Awaiting review", "number"), col("reopened", "Reopened", "number"), col("avgDays", "Avg. days to complete"), col("hours", "Hours logged", "number")],
      rows,
      summary: [{ label: "Employees", value: rows.length }, { label: "Tasks assigned", value: sumBy(rows, "assigned") }, { label: "Completed", value: sumBy(rows, "completed") }, { label: "Overdue now", value: sumBy(rows, "overdue") }],
      note: "Factual metrics only. 'Late (excused)' covers delays caused by dependencies, client decisions, management or scope changes.",
    };
  },

  async "budget-expense"(ctx, f) {
    requirePerm(ctx, "finance.view");
    const projects = await projectsOverview(ctx, { projectId: f.projectId });
    const expenses = await prisma.expense.findMany({ where: { orgId: ctx.orgId, projectId: { in: projects.map((p) => p.id) }, ...(f.from ? { date: { gte: f.from, lte: f.to } } : {}) }, include: { category: true } });
    const rows = projects.filter((p) => p.fin).map((p) => {
      const pe = expenses.filter((e) => e.projectId === p.id);
      const cats = {};
      for (const e of pe.filter((x) => x.status === "APPROVED")) cats[e.category.name] = (cats[e.category.name] || 0) + Number(e.amount);
      return { project: `${p.code} ${p.name}`, currency: p.currency, budget: p.fin.budget, estimatedCost: p.fin.estimatedCost, approved: p.fin.actualCost, pending: p.fin.pendingExpenses, remaining: p.fin.remainingBudget, utilization: pct(p.fin.budgetUtilization), topCategory: Object.entries(cats).sort((a, b) => b[1] - a[1])[0]?.[0] || "—" };
    });
    return {
      columns: [col("project", "Project"), col("currency", "Cur."), col("budget", "Budget", "money"), col("estimatedCost", "Estimated cost", "money"), col("approved", "Approved expenses", "money"), col("pending", "Pending", "money"), col("remaining", "Remaining budget", "money"), col("utilization", "Utilization"), col("topCategory", "Largest category")],
      rows,
      summary: [{ label: "Projects over budget", value: rows.filter((r) => r.remaining < 0).length }, { label: "Pending expenses (count)", value: expenses.filter((e) => e.status === "PENDING").length }],
      note: "Only approved expenses count toward actual cost. Amounts are in each project's currency.",
    };
  },

  async profitability(ctx, f) {
    const ov = await orgFinancialOverview(ctx, { projectId: f.projectId });
    const rows = ov.projects.map((p) => ({ project: `${p.code} ${p.name}`, client: p.client || "—", currency: p.currency, contract: p.contractValue, invoiced: p.totalInvoiced, collected: p.collected, recognized: p.recognizedRevenue, cost: p.actualCost, profit: p.actualProfit, cashProfit: p.cashProfit, margin: pct(p.profitMargin), estProfit: p.estimatedProfit }));
    const tot = (k) => Math.round(ov.projects.reduce((s, p) => s + p.base[k], 0) * 100) / 100;
    return {
      columns: [col("project", "Project"), col("client", "Client"), col("currency", "Cur."), col("contract", "Contract", "money"), col("invoiced", "Invoiced", "money"), col("collected", "Collected (cash)", "money"), col("recognized", "Recognized revenue", "money"), col("cost", "Actual cost", "money"), col("profit", "Actual profit", "money"), col("cashProfit", "Cash profit", "money"), col("margin", "Margin"), col("estProfit", "Estimated profit", "money")],
      rows,
      summary: [{ label: `Recognized revenue (${ov.base})`, value: tot("recognizedRevenue") }, { label: `Collected (${ov.base})`, value: tot("collected") }, { label: `Actual cost (${ov.base})`, value: tot("actualCost") }, { label: `Actual profit (${ov.base})`, value: tot("actualProfit") }],
      note: `Actual profit = recognized revenue − approved expenses. Cash profit = collected − approved expenses. Totals converted to ${ov.base} using manual exchange rates${ov.missingRates.length ? `; missing rates for ${ov.missingRates.join(", ")} (excluded)` : ""}.`,
    };
  },

  async "outstanding-payments"(ctx, f) {
    requirePerm(ctx, "finance.view");
    const invoices = await prisma.invoice.findMany({ where: { orgId: ctx.orgId, status: { in: ["SENT", "PARTIALLY_PAID"] }, ...(f.projectId ? { projectId: f.projectId } : {}) }, include: { client: true, project: true, payments: { where: { status: "CONFIRMED" } } }, orderBy: { dueDate: "asc" } });
    const schedules = await prisma.paymentSchedule.findMany({ where: { orgId: ctx.orgId, invoiceId: null, cancelledAt: null, status: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] }, ...(f.projectId ? { projectId: f.projectId } : {}) }, include: { project: { include: { client: true } }, payments: { where: { status: "CONFIRMED" } } }, orderBy: { dueDate: "asc" } });
    const now = new Date();
    const rows = [
      ...invoices.map((i) => {
        const paid = i.payments.reduce((s, p) => s.plus(D(p.amount)), D(0));
        const status = deriveInvoiceStatus({ status: i.status, total: i.total, paid, dueDate: i.dueDate, now });
        return { ref: i.number, kind: "Invoice", client: i.client.name, project: i.project?.name || "—", currency: i.currency, total: Number(i.total), paid: paid.toNumber(), balance: D(i.total).minus(paid).toNumber(), dueDate: d(i.dueDate), status: INVOICE_STATUSES[status], daysOverdue: status === "OVERDUE" ? daysOverdue({ dueDate: i.dueDate, category: "TODO" }, now) : 0 };
      }),
      ...schedules.map((s) => {
        const paid = s.payments.reduce((a, p) => a.plus(D(p.amount)), D(0));
        return { ref: s.title, kind: "Scheduled", client: s.project.client?.name || "—", project: s.project.name, currency: s.currency, total: Number(s.amount), paid: paid.toNumber(), balance: D(s.amount).minus(paid).toNumber(), dueDate: d(s.dueDate), status: SCHEDULE_STATUSES[s.status], daysOverdue: s.status === "OVERDUE" ? daysOverdue({ dueDate: s.dueDate, category: "TODO" }, now) : 0 };
      }),
    ].filter((r) => r.balance > 0);
    return {
      columns: [col("ref", "Reference"), col("kind", "Type"), col("client", "Client"), col("project", "Project"), col("currency", "Cur."), col("total", "Amount", "money"), col("paid", "Paid", "money"), col("balance", "Balance", "money"), col("dueDate", "Due"), col("status", "Status"), col("daysOverdue", "Days overdue", "number")],
      rows,
      summary: [{ label: "Open items", value: rows.length }, { label: "Overdue items", value: rows.filter((r) => r.daysOverdue > 0).length }],
    };
  },

  async "milestone-completion"(ctx, f) {
    const ms = await milestonesWithProgress({ orgId: ctx.orgId, project: projectScope(ctx, f.projectId ? { id: f.projectId } : {}) });
    const now = new Date();
    const rows = ms.map((m) => ({ project: m.project.name, milestone: m.title, deadline: d(m.deadline), progress: pct(m.progress), tasks: `${m.taskDone}/${m.taskTotal}`, status: MILESTONE_STATUSES[m.approvalStatus], approvedAt: d(m.approvedAt), onTime: m.approvedAt ? (m.deadline && d(m.approvedAt) > d(m.deadline) ? "Late" : "On time") : m.deadline && m.deadline < now ? "Missed" : "Open", payment: hasPerm(ctx, "finance.view") ? Number(m.paymentAmount) : "—" }));
    return {
      columns: [col("project", "Project"), col("milestone", "Milestone"), col("deadline", "Deadline"), col("progress", "Progress"), col("tasks", "Tasks done"), col("status", "Approval"), col("approvedAt", "Approved"), col("onTime", "Timeliness"), col("payment", "Payment", "money")],
      rows,
      summary: [{ label: "Milestones", value: rows.length }, { label: "Approved", value: rows.filter((r) => r.status === "Approved").length }, { label: "Missed", value: rows.filter((r) => r.onTime === "Missed").length }, { label: "Approved late", value: rows.filter((r) => r.onTime === "Late").length }],
    };
  },

  async "delayed-projects"(ctx, f) {
    const projects = (await projectsOverview(ctx, { projectId: f.projectId })).filter((p) => ["DELAYED", "AT_RISK"].includes(p.health));
    const rows = projects.map((p) => ({ project: `${p.code} ${p.name}`, manager: p.manager?.name || "—", health: HEALTH[p.health].label, deadline: d(p.deadline), progress: pct(p.progress), overdue: p.counts.overdue, reasons: p.healthReasons.map((r) => r.message).join(" ") }));
    return {
      columns: [col("project", "Project"), col("manager", "Manager"), col("health", "Health"), col("deadline", "Deadline"), col("progress", "Progress"), col("overdue", "Overdue tasks", "number"), col("reasons", "Why")],
      rows,
      summary: [{ label: "Delayed", value: rows.filter((r) => r.health === "Delayed").length }, { label: "At risk", value: rows.filter((r) => r.health === "At Risk").length }],
    };
  },

  async "team-workload"(ctx, f) {
    const members = await prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false }, ...(f.departmentId ? { departmentId: f.departmentId } : {}) }, include: { user: true, department: true } });
    const tasks = await prisma.task.findMany({ where: taskScope(ctx, { archivedAt: null, status: { category: { notIn: ["DONE", "CANCELLED"] } }, ...(f.projectId ? { projectId: f.projectId } : {}) }), select: { dueDate: true, estimatedHours: true, status: { select: { category: true } }, assignees: { select: { userId: true } } } });
    const weekAgo = new Date(Date.now() - 7 * DAY);
    const time = await prisma.timeEntry.groupBy({ by: ["userId"], where: { orgId: ctx.orgId, startedAt: { gte: weekAgo }, endedAt: { not: null } }, _sum: { minutes: true } });
    const now = new Date();
    const horizonFrom = toDay(now);
    const horizonTo = addDays(horizonFrom, 6);
    const timeOff = await prisma.timeOff.findMany({ where: { orgId: ctx.orgId, endDate: { gte: horizonFrom }, startDate: { lte: horizonTo } }, select: { userId: true, startDate: true, endDate: true } });
    const rows = members.map((m) => {
      const mine = tasks.filter((t) => t.assignees.some((a) => a.userId === m.userId));
      const est = mine.reduce((s, t) => s + Number(t.estimatedHours || 0), 0);
      // Capacity over the next 7 days, minus booked time off and organization holidays.
      const cap = availableCapacity(m.weeklyCapacityHours, timeOff, m.userId, horizonFrom, horizonTo);
      const load = cap ? Math.round((est / cap) * 100) : null;
      return { employee: m.user.name, department: m.department?.name || "—", open: mine.length, overdue: mine.filter((t) => isOverdue({ dueDate: t.dueDate, category: t.status.category }, now)).length, estHours: Math.round(est * 10) / 10, capacity: cap, daysOff: daysOffInRange(timeOff, m.userId, horizonFrom, horizonTo), load: pct(load), band: workloadBand(load), hours7d: Math.round(((time.find((x) => x.userId === m.userId)?._sum.minutes) || 0) / 6) / 10 };
    });
    return {
      columns: [col("employee", "Employee"), col("department", "Department"), col("open", "Open tasks", "number"), col("overdue", "Overdue", "number"), col("estHours", "Est. hours open", "number"), col("capacity", "Capacity next 7d (h)", "number"), col("daysOff", "Days off next 7d", "number"), col("load", "Load vs capacity"), col("band", "Band"), col("hours7d", "Hours last 7d", "number")],
      rows,
      summary: [{ label: "Over capacity", value: rows.filter((r) => r.band === "over").length }, { label: "Open tasks", value: sumBy(rows, "open") }],
    };
  },

  async "executive-summary"(ctx, f) {
    const projects = await projectsOverview(ctx, { projectId: f.projectId });
    const rows = projects.map((p) => ({ project: `${p.code} ${p.name}`, client: p.client?.name || "—", manager: p.manager?.name || "—", status: PROJECT_STATUSES[p.status], health: HEALTH[p.health].label, progress: pct(p.progress), deadline: d(p.deadline), budget: p.fin ? pct(p.fin.budgetUtilization) : "—", payment: p.paymentStatus || "—", outstandingTasks: p.counts.open, why: p.healthReasons.filter((r) => r.severity !== "INFO").map((r) => r.message).join(" ") }));
    const summary = [
      { label: "Active projects", value: projects.filter((p) => ["PLANNING", "IN_PROGRESS", "TESTING", "CLIENT_REVIEW"].includes(p.status)).length },
      { label: "Delayed", value: projects.filter((p) => p.health === "DELAYED").length },
      { label: "At risk", value: projects.filter((p) => p.health === "AT_RISK").length },
      { label: "Overdue tasks", value: projects.reduce((s, p) => s + p.counts.overdue, 0) },
    ];
    if (hasPerm(ctx, "finance.view")) {
      const ov = await orgFinancialOverview(ctx, {});
      summary.push({ label: `Collected (${ov.base})`, value: ov.totals.collected }, { label: `Outstanding (${ov.base})`, value: ov.totals.outstanding }, { label: `Approved expenses (${ov.base})`, value: ov.totals.expenses });
    }
    return {
      columns: [col("project", "Project"), col("client", "Client"), col("manager", "Manager"), col("status", "Status"), col("health", "Health"), col("progress", "Progress"), col("deadline", "Deadline"), col("budget", "Budget used"), col("payment", "Payment"), col("outstandingTasks", "Open tasks", "number"), col("why", "Attention")],
      rows,
      summary,
    };
  },
};

function col(key, label, type = "text") {
  return { key, label, type };
}
function sumBy(rows, k) {
  return rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
}
