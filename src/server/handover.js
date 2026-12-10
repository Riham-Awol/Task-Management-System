import "server-only";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { hasPerm, assertMember, taskScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { toDay } from "@/lib/calc/availability";
import { fmtDate } from "@/lib/utils";

/**
 * Handover: before (or during) time off, the person — or a people manager — passes open tasks
 * to a colleague. The away person is swapped for the colleague on each task; every change is a
 * new REASSIGNED history row with the handover note, so nothing is overwritten.
 *
 * Who may hand over to whom:
 * - task managers (task.assign or the project's manager) may hand over to any active staff member;
 * - everyone else (including the away person) only to someone already on that task's project,
 *   so a handover can't pull people into projects their managers didn't staff them on.
 * - The colleague must not be away themselves during the period.
 */
const OPEN = { notIn: ["DONE", "CANCELLED"] };

async function loadAbsence(ctx, timeOffId) {
  if (ctx.isClient) throw new ForbiddenError();
  const absence = await prisma.timeOff.findFirst({ where: { id: timeOffId, orgId: ctx.orgId }, include: { user: { select: { name: true } } } });
  if (!absence || !absence.userId) throw new NotFoundError("Time off not found.");
  if (absence.userId !== ctx.userId && !hasPerm(ctx, "member.manage")) throw new ForbiddenError();
  return absence;
}

/**
 * Staff who are free for the whole absence and could take work over. Without task.assign the
 * list is narrowed to people on the projects of `tasks` (what handOver would accept).
 */
export async function handoverCandidates(ctx, absence, tasks = null) {
  const [members, busy] = await Promise.all([
    prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false }, userId: { not: absence.userId } }, select: { userId: true, user: { select: { name: true } } }, orderBy: { user: { name: "asc" } } }),
    prisma.timeOff.findMany({ where: { orgId: ctx.orgId, userId: { not: null }, startDate: { lte: absence.endDate }, endDate: { gte: absence.startDate } }, select: { userId: true } }),
  ]);
  const away = new Set(busy.map((b) => b.userId));
  let allowed = null;
  if (tasks && !hasPerm(ctx, "task.assign")) {
    const projects = await prisma.project.findMany({ where: { orgId: ctx.orgId, id: { in: [...new Set(tasks.map((t) => t.projectId))] } }, select: { managerId: true, members: { select: { userId: true } } } });
    allowed = new Set(projects.flatMap((p) => [p.managerId, ...p.members.map((m) => m.userId)]).filter(Boolean));
  }
  return members.filter((m) => !away.has(m.userId) && (!allowed || allowed.has(m.userId))).map((m) => ({ value: m.userId, label: m.user.name }));
}

/** Open tasks of the away person that are due during the absence (or already overdue at its start). */
export async function handoverTasks(ctx, absence) {
  return prisma.task.findMany({
    where: taskScope(ctx, { archivedAt: null, assignees: { some: { userId: absence.userId } }, status: { category: OPEN }, dueDate: { lt: new Date(toDay(absence.endDate).getTime() + 86400000) } }),
    select: { id: true, title: true, dueDate: true, projectId: true, project: { select: { code: true } } },
    orderBy: { dueDate: "asc" },
    take: 100,
  });
}

export async function handOver(ctx, { timeOffId, toUserId, taskIds, note }) {
  const absence = await loadAbsence(ctx, timeOffId);
  if (toUserId === absence.userId) throw new AppError("Choose someone other than the person who is away.");
  await assertMember(ctx, toUserId);
  const clash = await prisma.timeOff.findFirst({ where: { orgId: ctx.orgId, userId: toUserId, startDate: { lte: absence.endDate }, endDate: { gte: absence.startDate } } });
  const target = await prisma.user.findUnique({ where: { id: toUserId }, select: { name: true } });
  if (clash) throw new AppError(`${target.name} is also away during this time. Choose someone else.`);

  const unique = [...new Set(taskIds)];
  const tasks = await prisma.task.findMany({
    where: taskScope(ctx, { id: { in: unique }, archivedAt: null, assignees: { some: { userId: absence.userId } }, status: { category: OPEN } }),
    include: { assignees: true, status: true, project: { select: { id: true, name: true, code: true, managerId: true, members: { where: { userId: toUserId }, select: { userId: true } } } } },
  });
  if (tasks.length !== unique.length) throw new AppError("Some of these tasks can no longer be handed over: they were closed, reassigned or aren't visible to you. Refresh and try again.");

  const notStaffed = tasks.filter((t) => {
    const manager = hasPerm(ctx, "task.assign") || t.project.managerId === ctx.userId;
    const onProject = t.project.members.length > 0 || t.project.managerId === toUserId;
    return !manager && !onProject;
  });
  if (notStaffed.length) {
    const names = [...new Set(notStaffed.map((t) => t.project.name))].join(", ");
    throw new ForbiddenError(`${target.name} isn't on ${names}. Ask the project manager to add them, or choose someone on the project.`);
  }

  const period = `${fmtDate(absence.startDate)}${toDay(absence.startDate).getTime() === toDay(absence.endDate).getTime() ? "" : ` – ${fmtDate(absence.endDate)}`}`;
  const reason = `Handover while ${absence.user.name} is away (${period})${note ? `: ${note}` : ""}`;

  await prisma.$transaction(async (tx) => {
    for (const t of tasks) {
      const prev = t.assignees.map((a) => a.userId);
      const next = [...new Set([...prev.filter((u) => u !== absence.userId), toUserId])];
      await tx.taskAssignee.deleteMany({ where: { taskId: t.id, userId: absence.userId } });
      if (!prev.includes(toUserId)) await tx.taskAssignee.create({ data: { taskId: t.id, userId: toUserId, assignedById: ctx.userId } });
      await tx.projectMember.createMany({ data: [{ projectId: t.projectId, userId: toUserId }], skipDuplicates: true });
      await tx.taskHistory.create({ data: { taskId: t.id, type: "REASSIGNED", actorId: ctx.userId, fromAssigneeIds: prev, toAssigneeIds: next, previousDueDate: t.dueDate, newDueDate: t.dueDate, previousStatus: t.status.name, newStatus: t.status.name, reason } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.handover", entityType: "Task", entityId: t.id, projectId: t.projectId, summary: `Handed "${t.title}" over to ${target.name} while ${absence.user.name} is away`, before: { assignees: prev }, after: { assignees: next }, ip: ctx.ip });
    }
  });

  const link = tasks.length === 1 ? `/o/${ctx.org.slug}/tasks/${tasks[0].id}` : `/o/${ctx.org.slug}/tasks?scope=my`;
  await notify(prisma, { orgId: ctx.orgId, userIds: [toUserId], excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `${absence.user.name} handed over ${tasks.length} task${tasks.length === 1 ? "" : "s"} to you`, body: `Away ${period}${note ? ` · ${note.slice(0, 200)}` : ""}`, link });
  if (absence.userId !== ctx.userId) {
    await notify(prisma, { orgId: ctx.orgId, userIds: [absence.userId], type: "TASK_ASSIGNED", title: `${tasks.length} of your tasks were handed over to ${target.name}`, body: `For your time off ${period}`, link: `/o/${ctx.org.slug}/team/availability` });
  }
  return { count: tasks.length };
}

export { loadAbsence };
