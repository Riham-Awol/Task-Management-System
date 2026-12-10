import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm, getAccessibleProject, getAccessibleTask, assertMember, hasPerm, taskScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { createsCycle, nextOccurrence, isOverdue } from "@/lib/calc/tasks";
import { validateCustomFields } from "@/server/projects";
import { DELAY_CATEGORIES } from "@/lib/constants";

const fmt = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "none");

function taskLink(ctx, task) {
  return `/o/${ctx.org.slug}/tasks/${task.id}`;
}

async function loadStatus(ctx, statusId) {
  const st = await prisma.taskStatus.findFirst({ where: { id: statusId, orgId: ctx.orgId } });
  if (!st) throw new NotFoundError("Status not found.");
  return st;
}

async function defaultStatus(orgId) {
  return (await prisma.taskStatus.findFirst({ where: { orgId, isDefault: true } })) || prisma.taskStatus.findFirst({ where: { orgId, category: "TODO" }, orderBy: { order: "asc" } });
}

function isAssignee(ctx, task) {
  return (task.assignees || []).some((a) => a.userId === ctx.userId);
}

/** Managers of a task: holders of task.assign, or the project's manager. */
function canManageTask(ctx, task, project) {
  return hasPerm(ctx, "task.assign") || project?.managerId === ctx.userId;
}

function canEditTask(ctx, task, project) {
  return hasPerm(ctx, "task.edit") || isAssignee(ctx, task) || project?.managerId === ctx.userId;
}

async function ensureProjectMembers(tx, projectId, userIds) {
  if (!userIds.length) return;
  await tx.projectMember.createMany({ data: userIds.map((userId) => ({ projectId, userId })), skipDuplicates: true });
}

async function nextNumber(tx, projectId) {
  // Serialize numbering per project.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"tasknum:" + projectId}))`;
  const max = await tx.task.aggregate({ where: { projectId }, _max: { number: true } });
  return (max._max.number || 0) + 1;
}

// ───────── create / update ─────────
export async function createTask(ctx, data) {
  requirePerm(ctx, "task.create");
  const project = await getAccessibleProject(ctx, data.projectId);
  if (project.archivedAt) throw new AppError("This project is archived.");
  const status = data.statusId ? await loadStatus(ctx, data.statusId) : await defaultStatus(ctx.orgId);
  if (data.parentId && !(await prisma.task.findFirst({ where: { id: data.parentId, projectId: project.id } }))) throw new NotFoundError("Parent task not found in this project.");
  if (data.milestoneId && !(await prisma.milestone.findFirst({ where: { id: data.milestoneId, projectId: project.id } }))) throw new NotFoundError("Milestone not found in this project.");
  if (data.departmentId && !(await prisma.department.findFirst({ where: { id: data.departmentId, orgId: ctx.orgId } }))) throw new NotFoundError("Department not found.");
  const assigneeIds = [...new Set(data.assigneeIds || [])];
  if (assigneeIds.some((u) => u !== ctx.userId) && !canManageTask(ctx, {}, project)) throw new ForbiddenError("You can only assign tasks to yourself.");
  for (const u of assigneeIds) await assertMember(ctx, u);
  const customFields = await validateCustomFields(ctx.orgId, "TASK", data.customFields);

  const task = await prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, project.id);
    const t = await tx.task.create({
      data: {
        orgId: ctx.orgId, projectId: project.id, parentId: data.parentId, milestoneId: data.milestoneId, number,
        title: data.title, description: data.description, departmentId: data.departmentId, priority: data.priority,
        statusId: status.id, startDate: data.startDate, dueDate: data.dueDate, originalDueDate: data.dueDate,
        estimatedHours: data.estimatedHours === null || data.estimatedHours === undefined ? null : String(data.estimatedHours),
        labels: data.labels, recurrence: data.recurrence || undefined, customFields, createdById: ctx.userId,
        position: Date.now() / 1000,
        completedAt: status.category === "DONE" ? new Date() : null,
        completedById: status.category === "DONE" ? ctx.userId : null,
        assignees: { create: assigneeIds.map((userId) => ({ userId, assignedById: ctx.userId })) },
      },
    });
    await tx.taskHistory.create({ data: { taskId: t.id, type: "CREATED", actorId: ctx.userId, newStatus: status.name, newDueDate: data.dueDate } });
    if (assigneeIds.length) await tx.taskHistory.create({ data: { taskId: t.id, type: "ASSIGNED", actorId: ctx.userId, toAssigneeIds: assigneeIds, newDueDate: data.dueDate, newStatus: status.name } });
    await ensureProjectMembers(tx, project.id, assigneeIds);
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.create", entityType: "Task", entityId: t.id, projectId: project.id, summary: `Created task ${project.code}-${number} "${t.title}"${assigneeIds.length ? ` assigned to ${assigneeIds.length} user(s)` : ""}`, ip: ctx.ip });
    return t;
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: assigneeIds, excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `New task: ${task.title}`, body: `${project.name}${task.dueDate ? ` · due ${fmt(task.dueDate)}` : ""}`, link: taskLink(ctx, task) });
  return task;
}

export async function updateTask(ctx, data) {
  const task = await getAccessibleTask(ctx, data.id, { assignees: true, status: true, project: true });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  if (data.milestoneId && !(await prisma.milestone.findFirst({ where: { id: data.milestoneId, projectId: task.projectId } }))) throw new NotFoundError("Milestone not found in this project.");
  if (data.parentId && (data.parentId === task.id || !(await prisma.task.findFirst({ where: { id: data.parentId, projectId: task.projectId } })))) throw new AppError("Invalid parent task.");
  if (data.departmentId && !(await prisma.department.findFirst({ where: { id: data.departmentId, orgId: ctx.orgId } }))) throw new NotFoundError("Department not found.");
  const customFields = await validateCustomFields(ctx.orgId, "TASK", data.customFields);
  const dueChanged = fmt(task.dueDate) !== fmt(data.dueDate);
  if (dueChanged && task.dueDate) {
    if (!canManageTask(ctx, task, task.project) && !hasPerm(ctx, "task.edit")) throw new ForbiddenError("You cannot change this deadline.");
    if (!data.reason) throw new AppError("Give a reason for changing the deadline.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.task.update({
      where: { id: task.id },
      data: {
        title: data.title, description: data.description, departmentId: data.departmentId, priority: data.priority,
        milestoneId: data.milestoneId, parentId: data.parentId, startDate: data.startDate, dueDate: data.dueDate,
        originalDueDate: task.originalDueDate || data.dueDate,
        estimatedHours: data.estimatedHours === null || data.estimatedHours === undefined ? null : String(data.estimatedHours),
        labels: data.labels, recurrence: data.recurrence ?? Prisma.DbNull, customFields,
        overdueNotifiedAt: dueChanged ? null : undefined, dueSoonNotifiedAt: dueChanged ? null : undefined,
      },
    });
    if (dueChanged) {
      await tx.taskHistory.create({ data: { taskId: task.id, type: "DUE_DATE_CHANGED", actorId: ctx.userId, previousDueDate: task.dueDate, newDueDate: data.dueDate, reason: data.reason } });
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.deadline_change", entityType: "Task", entityId: task.id, projectId: task.projectId, summary: `Deadline of "${task.title}" changed ${fmt(task.dueDate)} → ${fmt(data.dueDate)}${data.reason ? `: ${data.reason}` : ""}`, before: { dueDate: task.dueDate }, after: { dueDate: data.dueDate }, ip: ctx.ip });
    } else {
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.update", entityType: "Task", entityId: task.id, projectId: task.projectId, summary: `Updated task "${data.title}"`, ip: ctx.ip });
    }
  });
  const assigneesChanged = JSON.stringify([...(data.assigneeIds || [])].sort()) !== JSON.stringify(task.assignees.map((a) => a.userId).sort());
  if (assigneesChanged) await reassignTask(ctx, { taskId: task.id, assigneeIds: data.assigneeIds || [], reason: data.reason });
  if (data.statusId && data.statusId !== task.statusId) await changeStatus(ctx, { taskId: task.id, statusId: data.statusId });
  return { id: task.id };
}

// ───────── assignment ─────────
export async function reassignTask(ctx, { taskId, assigneeIds, reason, dueDate }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, status: true, project: true });
  const prev = task.assignees.map((a) => a.userId);
  const next = [...new Set(assigneeIds)];
  const onlySelf = next.every((u) => u === ctx.userId) && prev.every((u) => u === ctx.userId || next.includes(u));
  if (!canManageTask(ctx, task, task.project) && !(onlySelf && hasPerm(ctx, "task.edit"))) throw new ForbiddenError("You cannot reassign this task.");
  for (const u of next) await assertMember(ctx, u);
  const added = next.filter((u) => !prev.includes(u));
  const removed = prev.filter((u) => !next.includes(u));
  if (!added.length && !removed.length && dueDate === undefined) return;
  const type = prev.length === 0 ? "ASSIGNED" : next.length === 0 ? "UNASSIGNED" : "REASSIGNED";
  const newDue = dueDate === undefined ? task.dueDate : dueDate;
  await prisma.$transaction(async (tx) => {
    if (removed.length) await tx.taskAssignee.deleteMany({ where: { taskId, userId: { in: removed } } });
    if (added.length) await tx.taskAssignee.createMany({ data: added.map((userId) => ({ taskId, userId, assignedById: ctx.userId })) });
    if (dueDate !== undefined && fmt(dueDate) !== fmt(task.dueDate)) {
      await tx.task.update({ where: { id: taskId }, data: { dueDate, originalDueDate: task.originalDueDate || dueDate, overdueNotifiedAt: null } });
    }
    // Never overwrite: always append a new history row.
    await tx.taskHistory.create({
      data: { taskId, type, actorId: ctx.userId, fromAssigneeIds: prev, toAssigneeIds: next, previousDueDate: task.dueDate, newDueDate: newDue, previousStatus: task.status.name, newStatus: task.status.name, reason: reason || null },
    });
    await ensureProjectMembers(tx, task.projectId, added);
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.assign", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `${type === "ASSIGNED" ? "Assigned" : type === "UNASSIGNED" ? "Unassigned" : "Reassigned"} "${task.title}"${reason ? ` — ${reason}` : ""}`, before: { assignees: prev, dueDate: task.dueDate }, after: { assignees: next, dueDate: newDue }, ip: ctx.ip });
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: added, excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `Task assigned to you: ${task.title}`, body: reason || task.project.name, link: taskLink(ctx, task) });
  await notify(prisma, { orgId: ctx.orgId, userIds: removed, excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `You were unassigned from: ${task.title}`, body: reason, link: taskLink(ctx, task) });
}

/**
 * A client request that became this task is done when the task is done: mark it and tell the
 * client's portal users (only if the project is still shared with them).
 */
async function closeClientRequests(ctx, task) {
  const open = await prisma.clientRequest.findMany({ where: { orgId: ctx.orgId, taskId: task.id, status: { in: ["OPEN", "IN_PROGRESS"] } }, select: { id: true, title: true } });
  if (!open.length) return;
  await prisma.clientRequest.updateMany({ where: { id: { in: open.map((r) => r.id) } }, data: { status: "DONE" } });
  const project = task.project;
  if (!project?.clientId || !project.clientPortalEnabled) return;
  const clientUsers = await prisma.membership.findMany({ where: { orgId: ctx.orgId, clientId: project.clientId, status: "ACTIVE", role: { isClient: true } }, select: { userId: true } });
  for (const r of open) {
    await notify(prisma, { orgId: ctx.orgId, userIds: clientUsers.map((m) => m.userId), type: "PROJECT", title: `Done: ${r.title}`, body: project.name, link: `/portal/${ctx.org.slug}/projects/${project.id}` });
  }
}

// ───────── status, completion & review ─────────
async function openDependencies(taskId) {
  const deps = await prisma.taskDependency.findMany({ where: { taskId }, include: { dependsOn: { include: { status: true } } } });
  return deps.filter((d) => !["DONE", "CANCELLED"].includes(d.dependsOn.status.category)).map((d) => d.dependsOn);
}

export async function changeStatus(ctx, { taskId, statusId, position }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, status: true, project: true });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  const target = await loadStatus(ctx, statusId);
  const from = task.status;
  if (from.id === target.id) {
    if (position !== undefined && position !== null) await prisma.task.update({ where: { id: taskId }, data: { position } });
    return;
  }
  if (from.category === "DONE" && target.category !== "DONE") {
    throw new AppError("Completed tasks must be reopened with a reason.", "REOPEN_REQUIRED");
  }
  if (target.category === "DONE") return completeTask(ctx, { taskId, targetStatusId: target.id, position });

  await prisma.$transaction(async (tx) => {
    await tx.task.update({ where: { id: taskId }, data: { statusId: target.id, position: position ?? undefined, ...(target.category === "CANCELLED" ? { completedAt: null } : {}) } });
    await tx.taskHistory.create({ data: { taskId, type: "STATUS_CHANGED", actorId: ctx.userId, previousStatus: from.name, newStatus: target.name, previousDueDate: task.dueDate, newDueDate: task.dueDate } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.status_change", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `"${task.title}" ${from.name} → ${target.name}`, ip: ctx.ip });
  });
  if (task.project.managerId && target.category === "REVIEW") {
    await notify(prisma, { orgId: ctx.orgId, userIds: [task.project.managerId], excludeUserId: ctx.userId, type: "TASK_REVIEW", title: `Ready for review: ${task.title}`, link: taskLink(ctx, task) });
  }
}

/**
 * Mark a task complete with accountability data. When the organization requires
 * review and the user cannot review, the task moves to a review status with a
 * PENDING review instead of Done.
 */
export async function completeTask(ctx, { taskId, completionNotes = null, actualMinutes = null, targetStatusId = null, position }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, status: true, project: true, subtasks: { include: { status: true } } });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  if (task.status.category === "DONE") throw new AppError("Task is already complete.");
  const blockers = await openDependencies(taskId);
  if (blockers.length) throw new AppError(`Blocked by unfinished dependencies: ${blockers.map((b) => b.title).join(", ")}`);
  const openSubtasks = task.subtasks.filter((s) => !["DONE", "CANCELLED"].includes(s.status.category));
  if (openSubtasks.length) throw new AppError(`Finish ${openSubtasks.length} open subtask(s) first.`);

  const needsReview = ctx.settings.requireTaskReview && !hasPerm(ctx, "task.review");
  let target;
  if (needsReview) {
    target = await prisma.taskStatus.findFirst({ where: { orgId: ctx.orgId, category: "REVIEW" }, orderBy: { order: "asc" } });
    if (!target) throw new AppError("Review is required but no review status exists. Ask an admin to add one.");
  } else {
    target = targetStatusId ? await loadStatus(ctx, targetStatusId) : await prisma.taskStatus.findFirst({ where: { orgId: ctx.orgId, category: "DONE" }, orderBy: { order: "asc" } });
  }
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    if (actualMinutes && actualMinutes > 0) {
      await tx.timeEntry.create({ data: { orgId: ctx.orgId, userId: ctx.userId, projectId: task.projectId, taskId, startedAt: new Date(now.getTime() - actualMinutes * 60000), endedAt: now, minutes: Math.round(actualMinutes), isManual: true, description: "Logged on completion" } });
    }
    const t = await tx.task.update({
      where: { id: taskId },
      data: {
        statusId: target.id, position: position ?? undefined, completedAt: now, completedById: ctx.userId,
        completionNotes: completionNotes ?? task.completionNotes,
        reviewStatus: needsReview ? "PENDING" : hasPerm(ctx, "task.review") && ctx.settings.requireTaskReview ? "APPROVED" : "NONE",
        reviewerId: needsReview ? null : ctx.settings.requireTaskReview ? ctx.userId : null,
        reviewedAt: needsReview ? null : ctx.settings.requireTaskReview ? now : null,
      },
    });
    await tx.taskHistory.create({ data: { taskId, type: "COMPLETED", actorId: ctx.userId, previousStatus: task.status.name, newStatus: target.name, previousDueDate: task.dueDate, newDueDate: task.dueDate, reason: completionNotes, meta: { needsReview, onTime: !task.dueDate || !isOverdue({ dueDate: task.dueDate, category: "TODO" }, now) } } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.complete", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `${needsReview ? "Submitted for review" : "Completed"} "${task.title}"`, ip: ctx.ip });
    // Recurring: spawn the next occurrence
    if (task.recurrence && !needsReview) await spawnRecurrence(tx, ctx.orgId, t);
    return t;
  });
  if (!needsReview && target.category === "DONE") await closeClientRequests(ctx, task);
  if (needsReview) {
    const reviewers = [task.project.managerId].filter(Boolean);
    await notify(prisma, { orgId: ctx.orgId, userIds: reviewers, excludeUserId: ctx.userId, type: "TASK_REVIEW", title: `Review requested: ${task.title}`, body: completionNotes, link: taskLink(ctx, task) });
  }
  return result;
}

export async function spawnRecurrence(tx, orgId, task) {
  const base = task.dueDate || task.startDate || new Date();
  const nextDue = nextOccurrence(base, task.recurrence);
  if (!nextDue) return null;
  const exists = await tx.task.findFirst({ where: { recurrenceOfId: task.recurrenceOfId || task.id, dueDate: nextDue } });
  if (exists) return null;
  const status = await defaultStatus(orgId);
  const assignees = await tx.taskAssignee.findMany({ where: { taskId: task.id } });
  const number = await nextNumber(tx, task.projectId);
  const shift = task.startDate && task.dueDate ? task.dueDate - task.startDate : 0;
  const created = await tx.task.create({
    data: {
      orgId, projectId: task.projectId, milestoneId: task.milestoneId, number, title: task.title, description: task.description,
      departmentId: task.departmentId, priority: task.priority, statusId: status.id, startDate: shift ? new Date(nextDue - shift) : null,
      dueDate: nextDue, originalDueDate: nextDue, estimatedHours: task.estimatedHours, labels: task.labels, recurrence: task.recurrence,
      recurrenceOfId: task.recurrenceOfId || task.id, createdById: task.createdById, position: Date.now() / 1000,
      assignees: { create: assignees.map((a) => ({ userId: a.userId, assignedById: a.assignedById })) },
    },
  });
  await tx.taskHistory.create({ data: { taskId: created.id, type: "CREATED", reason: "Recurring task occurrence", newDueDate: nextDue, toAssigneeIds: assignees.map((a) => a.userId) } });
  return created;
}

export async function reviewTask(ctx, { taskId, decision, feedback }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, status: true, project: true });
  if (!hasPerm(ctx, "task.review") && task.project.managerId !== ctx.userId) throw new ForbiddenError();
  if (task.reviewStatus !== "PENDING") throw new AppError("This task is not awaiting review.");
  if (task.completedById === ctx.userId && !hasPerm(ctx, "task.review")) throw new ForbiddenError("You cannot review your own work.");
  const now = new Date();
  const target = decision === "APPROVED"
    ? await prisma.taskStatus.findFirst({ where: { orgId: ctx.orgId, category: "DONE" }, orderBy: { order: "asc" } })
    : await prisma.taskStatus.findFirst({ where: { orgId: ctx.orgId, category: "IN_PROGRESS" }, orderBy: { order: "asc" } });
  await prisma.$transaction(async (tx) => {
    const t = await tx.task.update({
      where: { id: taskId },
      data: {
        reviewStatus: decision, reviewerId: ctx.userId, reviewFeedback: feedback, reviewedAt: now, statusId: target.id,
        ...(decision === "REJECTED" ? { completedAt: null, completedById: null } : {}),
      },
    });
    await tx.taskHistory.create({ data: { taskId, type: decision === "APPROVED" ? "REVIEW_APPROVED" : "REVIEW_REJECTED", actorId: ctx.userId, previousStatus: task.status.name, newStatus: target.name, reason: feedback } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: decision === "APPROVED" ? "task.review_approve" : "task.review_reject", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `${decision === "APPROVED" ? "Approved" : "Rejected"} completion of "${task.title}"${feedback ? `: ${feedback}` : ""}`, ip: ctx.ip });
    if (decision === "APPROVED" && task.recurrence) await spawnRecurrence(tx, ctx.orgId, t);
  });
  if (decision === "APPROVED") await closeClientRequests(ctx, task);
  await notify(prisma, { orgId: ctx.orgId, userIds: task.assignees.map((a) => a.userId), excludeUserId: ctx.userId, type: "TASK_REVIEW", title: `${decision === "APPROVED" ? "Approved" : "Changes requested"}: ${task.title}`, body: feedback, link: taskLink(ctx, task) });
}

export async function reopenTask(ctx, { taskId, reason }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, status: true, project: true });
  if (!hasPerm(ctx, "task.review") && task.project.managerId !== ctx.userId) throw new ForbiddenError("Only authorized managers can reopen completed tasks.");
  if (!["DONE", "REVIEW"].includes(task.status.category) && task.reviewStatus !== "PENDING") throw new AppError("Only completed tasks can be reopened.");
  const target = await prisma.taskStatus.findFirst({ where: { orgId: ctx.orgId, category: "IN_PROGRESS" }, orderBy: { order: "asc" } }) || (await defaultStatus(ctx.orgId));
  await prisma.$transaction(async (tx) => {
    await tx.task.update({ where: { id: taskId }, data: { statusId: target.id, completedAt: null, completedById: null, reviewStatus: "NONE", reopenCount: { increment: 1 } } });
    await tx.taskHistory.create({ data: { taskId, type: "REOPENED", actorId: ctx.userId, previousStatus: task.status.name, newStatus: target.name, reason, meta: { previousCompletedAt: task.completedAt, previousCompletedById: task.completedById } } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.reopen", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `Reopened "${task.title}": ${reason}`, ip: ctx.ip });
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: task.assignees.map((a) => a.userId), excludeUserId: ctx.userId, type: "TASK_REVIEW", title: `Task reopened: ${task.title}`, body: reason, link: taskLink(ctx, task) });
}

// ───────── deadlines & delays ─────────
export async function changeDueDate(ctx, { taskId, dueDate, reason }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, status: true, project: true });
  if (!canManageTask(ctx, task, task.project)) throw new ForbiddenError("Only managers can revise deadlines.");
  await prisma.$transaction(async (tx) => {
    await tx.task.update({ where: { id: taskId }, data: { dueDate, originalDueDate: task.originalDueDate || task.dueDate || dueDate, overdueNotifiedAt: null, dueSoonNotifiedAt: null } });
    await tx.taskHistory.create({ data: { taskId, type: "DUE_DATE_CHANGED", actorId: ctx.userId, previousDueDate: task.dueDate, newDueDate: dueDate, previousStatus: task.status.name, newStatus: task.status.name, reason } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.deadline_change", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `Deadline of "${task.title}" revised ${fmt(task.dueDate)} → ${fmt(dueDate)}: ${reason}`, before: { dueDate: task.dueDate }, after: { dueDate }, ip: ctx.ip });
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: task.assignees.map((a) => a.userId), excludeUserId: ctx.userId, type: "TASK_DUE_SOON", title: `Deadline revised: ${task.title}`, body: `New due date ${fmt(dueDate)} — ${reason}`, link: taskLink(ctx, task) });
}

export async function explainDelay(ctx, { taskId, category, explanation, requestedDueDate }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, status: true, project: true });
  if (!isAssignee(ctx, task) && !canManageTask(ctx, task, task.project)) throw new ForbiddenError("Only the assignee can explain a delay.");
  await prisma.$transaction(async (tx) => {
    await tx.taskDelay.create({ data: { taskId, userId: ctx.userId, category, explanation, previousDueDate: task.dueDate, requestedDueDate } });
    await tx.taskHistory.create({ data: { taskId, type: "DELAY_EXPLAINED", actorId: ctx.userId, previousDueDate: task.dueDate, newDueDate: requestedDueDate, reason: `${DELAY_CATEGORIES[category]}: ${explanation}`, meta: { category } } });
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.delay_explained", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `Delay explanation for "${task.title}" (${DELAY_CATEGORIES[category]})`, ip: ctx.ip });
  });
  if (task.project.managerId) {
    await notify(prisma, { orgId: ctx.orgId, userIds: [task.project.managerId], excludeUserId: ctx.userId, type: "TASK_OVERDUE", title: `Delay explained: ${task.title}`, body: `${DELAY_CATEGORIES[category]} — ${explanation}${requestedDueDate ? ` (requests ${fmt(requestedDueDate)})` : ""}`, link: taskLink(ctx, task) });
  }
}

// ───────── dependencies, checklist, delete ─────────
export async function addDependency(ctx, { taskId, dependsOnId }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, project: true });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  const other = await getAccessibleTask(ctx, dependsOnId);
  if (other.projectId !== task.projectId) throw new AppError("Dependencies must be in the same project.");
  const edges = await prisma.taskDependency.findMany({ where: { task: { projectId: task.projectId } } });
  if (createsCycle(edges, taskId, dependsOnId)) throw new AppError("That dependency would create a cycle.");
  await prisma.taskDependency.upsert({ where: { taskId_dependsOnId: { taskId, dependsOnId } }, create: { taskId, dependsOnId }, update: {} });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.dependency_add", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `"${task.title}" now depends on "${other.title}"`, ip: ctx.ip });
}

export async function removeDependency(ctx, { taskId, dependsOnId }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, project: true });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  await prisma.taskDependency.deleteMany({ where: { taskId, dependsOnId } });
}

export async function addChecklistItem(ctx, { taskId, text }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, project: true });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  const count = await prisma.taskChecklistItem.count({ where: { taskId } });
  return prisma.taskChecklistItem.create({ data: { taskId, text, order: count } });
}

export async function toggleChecklistItem(ctx, itemId) {
  const item = await prisma.taskChecklistItem.findUnique({ where: { id: itemId } });
  if (!item) throw new NotFoundError();
  const task = await getAccessibleTask(ctx, item.taskId, { assignees: true, project: true });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  await prisma.taskChecklistItem.update({ where: { id: itemId }, data: { done: !item.done, doneById: item.done ? null : ctx.userId, doneAt: item.done ? null : new Date() } });
}

export async function deleteChecklistItem(ctx, itemId) {
  const item = await prisma.taskChecklistItem.findUnique({ where: { id: itemId } });
  if (!item) throw new NotFoundError();
  const task = await getAccessibleTask(ctx, item.taskId, { assignees: true, project: true });
  if (!canEditTask(ctx, task, task.project)) throw new ForbiddenError();
  await prisma.taskChecklistItem.delete({ where: { id: itemId } });
}

export async function archiveTask(ctx, taskId, archive = true) {
  const task = await getAccessibleTask(ctx, taskId, { project: true });
  if (!hasPerm(ctx, "task.delete") && task.project.managerId !== ctx.userId) throw new ForbiddenError();
  await prisma.task.update({ where: { id: taskId }, data: { archivedAt: archive ? new Date() : null } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: archive ? "task.archive" : "task.restore", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `${archive ? "Archived" : "Restored"} task "${task.title}"`, ip: ctx.ip });
}

export async function deleteTask(ctx, taskId) {
  requirePerm(ctx, "task.delete");
  const task = await getAccessibleTask(ctx, taskId, { _count: { select: { timeEntries: true } } });
  if (task._count.timeEntries) throw new AppError("Tasks with logged time cannot be deleted. Archive it instead.");
  await prisma.task.delete({ where: { id: taskId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "task.delete", entityType: "Task", entityId: taskId, projectId: task.projectId, summary: `Deleted task "${task.title}"`, ip: ctx.ip });
}

// ───────── queries ─────────
export function buildTaskWhere(ctx, f = {}) {
  const where = taskScope(ctx, { archivedAt: null });
  if (f.projectId) where.projectId = f.projectId;
  if (f.assigneeId === "me") where.assignees = { some: { userId: ctx.userId } };
  else if (f.assigneeId === "none") where.assignees = { none: {} };
  else if (f.assigneeId) where.assignees = { some: { userId: f.assigneeId } };
  if (f.statusId) where.statusId = f.statusId;
  if (f.category) where.status = { category: { in: String(f.category).split(",") } };
  if (f.priority) where.priority = f.priority;
  if (f.departmentId) where.departmentId = f.departmentId;
  if (f.milestoneId) where.milestoneId = f.milestoneId;
  if (f.label) where.labels = { has: f.label };
  if (f.q) where.OR = [{ title: { contains: f.q, mode: "insensitive" } }, { description: { contains: f.q, mode: "insensitive" } }];
  if (f.overdue === "1") {
    where.dueDate = { lt: new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z") };
    where.status = { category: { notIn: ["DONE", "CANCELLED"] } };
  }
  if (f.parentOnly === "1") where.parentId = null;
  if (f.from || f.to) {
    where.dueDate = { ...(where.dueDate || {}), ...(f.from ? { gte: new Date(f.from) } : {}), ...(f.to ? { lte: new Date(f.to) } : {}) };
  }
  return where;
}

export const TASK_SORTS = {
  due: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "desc" }],
  priority: [{ priority: "desc" }, { dueDate: { sort: "asc", nulls: "last" } }],
  created: [{ createdAt: "desc" }],
  updated: [{ updatedAt: "desc" }],
  title: [{ title: "asc" }],
};

export async function listTasks(ctx, filters = {}, { take = 500 } = {}) {
  return prisma.task.findMany({
    where: buildTaskWhere(ctx, filters),
    include: {
      status: true,
      project: { select: { id: true, name: true, code: true } },
      assignees: { include: { user: { select: { id: true, name: true, avatarColor: true } } } },
      _count: { select: { subtasks: true, comments: true, dependencies: true } },
    },
    orderBy: TASK_SORTS[filters.sort] || [{ position: "asc" }, ...TASK_SORTS.due],
    take,
  });
}
