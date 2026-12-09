import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";
import { daysOverdue, startOfDayUTC } from "@/lib/calc/tasks";
import { DEFAULT_ORG_SETTINGS } from "@/lib/constants";
import { checkProjectBudgetAlerts, refreshScheduleStatus } from "@/server/finance";
import { spawnRecurrence } from "@/server/tasks";
import { runDetection } from "@/server/cost/detection";
import { usersWithPermission } from "@/lib/notify";
import { runDueSchedules } from "@/server/platform/scheduled-reports";
import { deliverPending } from "@/server/platform/webhooks";

const DAY = 86400000;

/**
 * Periodic maintenance. Idempotent: every notification is guarded by a
 * "notified at" marker so repeated runs never spam users.
 * Run via `npm run jobs`, the /api/cron endpoint, or JOBS_INTERVAL_MINUTES.
 */
export async function runJobs(now = new Date()) {
  const result = { overdue: 0, dueSoon: 0, paymentsOverdue: 0, budgetAlerts: 0, recurring: 0, costFindings: 0 };
  const today = new Date(startOfDayUTC(now));
  const orgs = await prisma.organization.findMany({ where: { suspendedAt: null } });
  for (const org of orgs) {
    const s = { ...DEFAULT_ORG_SETTINGS, ...(org.settings || {}) };

    // 1. Overdue tasks → assignee (+ project manager when configured)
    const overdue = await prisma.task.findMany({
      where: { orgId: org.id, archivedAt: null, dueDate: { lt: today }, overdueNotifiedAt: null, status: { category: { notIn: ["DONE", "CANCELLED"] } } },
      include: { assignees: true, project: { select: { managerId: true, name: true } } },
    });
    for (const t of overdue) {
      const days = daysOverdue({ dueDate: t.dueDate, category: "TODO" }, now);
      const link = `/o/${org.slug}/tasks/${t.id}`;
      await notify(prisma, { orgId: org.id, userIds: t.assignees.map((a) => a.userId), type: "TASK_OVERDUE", title: `Overdue (${days}d): ${t.title}`, body: `${t.project.name}. If something outside your control is blocking it, submit a delay explanation.`, link });
      if (s.notifyManagerOnOverdue && t.project.managerId) await notify(prisma, { orgId: org.id, userIds: [t.project.managerId], excludeUserId: t.assignees.length === 1 ? t.assignees[0].userId : null, type: "TASK_OVERDUE", title: `Task overdue in ${t.project.name}: ${t.title}`, link });
      await prisma.task.update({ where: { id: t.id }, data: { overdueNotifiedAt: now } });
      result.overdue++;
    }

    // 2. Upcoming deadlines
    const soon = await prisma.task.findMany({
      where: { orgId: org.id, archivedAt: null, dueSoonNotifiedAt: null, dueDate: { gte: today, lte: new Date(today.getTime() + s.dueSoonDays * DAY) }, status: { category: { notIn: ["DONE", "CANCELLED"] } } },
      include: { assignees: true },
    });
    for (const t of soon) {
      await notify(prisma, { orgId: org.id, userIds: t.assignees.map((a) => a.userId), type: "TASK_DUE_SOON", title: `Due ${t.dueDate.toISOString().slice(0, 10)}: ${t.title}`, link: `/o/${org.slug}/tasks/${t.id}` });
      await prisma.task.update({ where: { id: t.id }, data: { dueSoonNotifiedAt: now } });
      result.dueSoon++;
    }

    // 3. Payment schedules: refresh derived status and alert on overdue
    const schedules = await prisma.paymentSchedule.findMany({ where: { orgId: org.id, cancelledAt: null, refundedAt: null, status: { notIn: ["PAID", "CANCELLED", "REFUNDED"] } }, include: { project: { select: { managerId: true, name: true } } } });
    const financeUsers = (await prisma.membership.findMany({ where: { orgId: org.id, status: "ACTIVE", role: { permissions: { has: "finance.manage" } } }, select: { userId: true } })).map((m) => m.userId);
    for (const sc of schedules) {
      const status = await refreshScheduleStatus(prisma, sc.id, now);
      if (status === "OVERDUE" && !sc.overdueNotifiedAt) {
        await notify(prisma, { orgId: org.id, userIds: [...financeUsers, sc.project.managerId], type: "PAYMENT", title: `Client payment overdue: ${sc.title}`, body: `${sc.amount} ${sc.currency} was due ${sc.dueDate.toISOString().slice(0, 10)} (${sc.project.name})`, link: `/o/${org.slug}/finance/schedules` });
        await prisma.paymentSchedule.update({ where: { id: sc.id }, data: { overdueNotifiedAt: now } });
        result.paymentsOverdue++;
      }
    }

    // 4. Budget alerts for active projects with a budget
    const projects = await prisma.project.findMany({ where: { orgId: org.id, archivedAt: null, budget: { gt: 0 }, status: { notIn: ["CANCELLED", "DELIVERED", "COMPLETED"] } }, select: { id: true } });
    for (const p of projects) result.budgetAlerts += (await checkProjectBudgetAlerts(org.id, p.id, org.slug)).length;

    // 5. Recurring tasks whose next occurrence is due but was never generated
    //    (e.g. the previous occurrence was left open past its due date).
    const recurring = await prisma.task.findMany({ where: { orgId: org.id, archivedAt: null, recurrence: { not: Prisma.DbNull }, dueDate: { lt: today } } });
    for (const t of recurring) {
      const created = await prisma.$transaction((tx) => spawnRecurrence(tx, org.id, t));
      if (created) result.recurring++;
    }

    // 6. Cost leakage detection (only for orgs that hold cost data)
    const hasCostData = (await prisma.spendTransaction.count({ where: { orgId: org.id }, take: 1 })) + (await prisma.subscription.count({ where: { orgId: org.id }, take: 1 })) + (await prisma.supplierInvoice.count({ where: { orgId: org.id }, take: 1 }));
    if (hasCostData) {
      const r = await runDetection(org, { now });
      result.costFindings += r.created;
      result.automations = (result.automations || 0) + (r.automation?.fired || 0);
      if (r.created) {
        const recipients = await usersWithPermission(org.id, "savings.manage");
        await notify(prisma, { orgId: org.id, userIds: recipients, type: "COST_FINDING", title: `${r.created} new cost finding(s) to review`, link: `/o/${org.slug}/cost/leakage` });
      }
    }
  }
  // Scheduled reports and webhook deliveries (retries with backoff)
  const sched = await runDueSchedules(now);
  result.scheduledReports = sched.delivered;
  const hooks = await deliverPending({ now });
  result.webhooksDelivered = hooks.delivered;
  result.webhooksFailed = hooks.failed;
  // Abandoned import previews
  await prisma.importJob.updateMany({ where: { status: "PREVIEW", createdAt: { lt: new Date(now - 7 * DAY) } }, data: { status: "CANCELLED" } });
  // Housekeeping
  await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.verificationToken.deleteMany({ where: { expiresAt: { lt: new Date(now - 7 * DAY) } } });
  await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  return result;
}
