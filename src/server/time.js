import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { getAccessibleTask, getAccessibleProject, hasPerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";

export async function runningTimer(ctx) {
  return prisma.timeEntry.findFirst({ where: { orgId: ctx.orgId, userId: ctx.userId, endedAt: null, isManual: false }, include: { task: { select: { id: true, title: true } }, project: { select: { name: true } } } });
}

export async function startTimer(ctx, { taskId, description }) {
  const task = await getAccessibleTask(ctx, taskId);
  const running = await runningTimer(ctx);
  if (running) await stopTimer(ctx);
  return prisma.timeEntry.create({ data: { orgId: ctx.orgId, userId: ctx.userId, projectId: task.projectId, taskId, startedAt: new Date(), description } });
}

export async function stopTimer(ctx) {
  const running = await runningTimer(ctx);
  if (!running) throw new AppError("No timer is running.");
  const endedAt = new Date();
  const minutes = Math.max(1, Math.round((endedAt - running.startedAt) / 60000));
  // Cap runaway timers at 12 hours; users can correct with a manual entry.
  const capped = Math.min(minutes, 12 * 60);
  return prisma.timeEntry.update({ where: { id: running.id }, data: { endedAt, minutes: capped } });
}

export async function saveTimeEntry(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (data.taskId) {
    const t = await getAccessibleTask(ctx, data.taskId);
    if (t.projectId !== project.id) throw new AppError("Task is not part of this project.");
  }
  if (data.startedAt > new Date(Date.now() + 86400000)) throw new AppError("Time entries cannot be in the future.");
  const endedAt = new Date(data.startedAt.getTime() + data.minutes * 60000);
  const payload = { projectId: project.id, taskId: data.taskId, startedAt: data.startedAt, endedAt, minutes: data.minutes, description: data.description, billable: data.billable, isManual: true };
  if (data.id) {
    const e = await prisma.timeEntry.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
    if (!e) throw new NotFoundError();
    if (e.userId !== ctx.userId) throw new ForbiddenError("You can only edit your own time.");
    const updated = await prisma.timeEntry.update({ where: { id: e.id }, data: payload });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "time.update", entityType: "TimeEntry", entityId: e.id, projectId: project.id, summary: `Edited time entry ${e.minutes} → ${data.minutes} min`, ip: ctx.ip });
    return updated;
  }
  return prisma.timeEntry.create({ data: { ...payload, orgId: ctx.orgId, userId: ctx.userId } });
}

export async function deleteTimeEntry(ctx, id) {
  const e = await prisma.timeEntry.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!e) throw new NotFoundError();
  if (e.userId !== ctx.userId) throw new ForbiddenError();
  await prisma.timeEntry.delete({ where: { id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "time.delete", entityType: "TimeEntry", entityId: id, projectId: e.projectId, summary: `Deleted time entry of ${e.minutes} min`, ip: ctx.ip });
}

/** Entries visible to ctx: own entries, or everyone's with time.view_all. */
export async function listTimeEntries(ctx, { userId, from, to, projectId } = {}) {
  const who = userId && userId !== ctx.userId ? (hasPerm(ctx, "time.view_all") ? userId : ctx.userId) : userId || ctx.userId;
  const where = { orgId: ctx.orgId, endedAt: { not: null } };
  if (who !== "all") where.userId = who;
  else if (!hasPerm(ctx, "time.view_all")) where.userId = ctx.userId;
  if (projectId) where.projectId = projectId;
  if (from || to) where.startedAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
  return prisma.timeEntry.findMany({ where, include: { task: { select: { id: true, title: true, number: true } }, project: { select: { id: true, name: true, code: true } }, user: { select: { id: true, name: true } } }, orderBy: { startedAt: "desc" }, take: 1000 });
}
