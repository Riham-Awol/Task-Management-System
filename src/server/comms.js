import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm, getAccessibleProject, getAccessibleTask, assertMember, hasPerm, projectScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { extractMentionHandles } from "@/lib/calc/tasks";
import { createTask } from "@/server/tasks";

/** Resolve @handles (email local part, or first name, or "first.last") to member ids. */
async function resolveMentions(orgId, body) {
  const handles = extractMentionHandles(body);
  if (!handles.length) return [];
  const members = await prisma.membership.findMany({ where: { orgId, status: "ACTIVE" }, select: { userId: true, user: { select: { email: true, name: true } } } });
  const ids = new Set();
  for (const m of members) {
    const local = m.user.email.split("@")[0].toLowerCase();
    const dotted = m.user.name.toLowerCase().trim().replace(/\s+/g, ".");
    const first = m.user.name.toLowerCase().split(/\s+/)[0];
    if (handles.some((h) => h === local || h === dotted || h === first)) ids.add(m.userId);
  }
  return [...ids];
}

/**
 * Add a comment to a task, project discussion or bug. Client users may only
 * post non-internal project messages on shared projects.
 */
export async function addComment(ctx, { taskId, projectId, bugId, body, isInternal }) {
  let link, recipients = [], projectRef, title;
  if (ctx.isClient) {
    if (!projectId || taskId || bugId) throw new ForbiddenError();
    isInternal = false;
  }
  if (taskId) {
    const task = await getAccessibleTask(ctx, taskId, { assignees: true, project: true });
    link = `/o/${ctx.org.slug}/tasks/${task.id}`;
    recipients = [...task.assignees.map((a) => a.userId), task.createdById];
    projectRef = task.projectId;
    title = task.title;
    projectId = null;
  } else if (bugId) {
    const bug = await prisma.bug.findFirst({ where: { id: bugId, orgId: ctx.orgId, project: projectScope(ctx) } });
    if (!bug) throw new NotFoundError();
    link = `/o/${ctx.org.slug}/qa/bugs/${bug.id}`;
    recipients = [bug.assigneeId, bug.reporterId];
    projectRef = bug.projectId;
    title = `Bug #${bug.number}`;
    projectId = null;
  } else if (projectId) {
    const project = await getAccessibleProject(ctx, projectId);
    link = `/o/${ctx.org.slug}/projects/${project.id}/discussion`;
    recipients = [project.managerId];
    projectRef = project.id;
    title = project.name;
  } else throw new AppError("Choose what to comment on.");

  const mentions = await resolveMentions(ctx.orgId, body);
  // Clients cannot see internal comments, so don't notify them about those
  let mentionIds = mentions;
  if (isInternal) {
    const clientIds = (await prisma.membership.findMany({ where: { orgId: ctx.orgId, userId: { in: mentions }, role: { isClient: true } }, select: { userId: true } })).map((m) => m.userId);
    mentionIds = mentions.filter((m) => !clientIds.includes(m));
  }
  const c = await prisma.comment.create({ data: { orgId: ctx.orgId, authorId: ctx.userId, taskId, projectId, bugId, body, isInternal, mentions: mentionIds } });
  await prisma.project.updateMany({ where: { id: projectRef, orgId: ctx.orgId }, data: { lastActivityAt: new Date() } });
  await notify(prisma, { orgId: ctx.orgId, userIds: mentionIds, excludeUserId: ctx.userId, type: "MENTION", title: `${ctx.user.name} mentioned you on ${title}`, body: body.slice(0, 200), link });
  await notify(prisma, { orgId: ctx.orgId, userIds: recipients.filter((r) => !mentionIds.includes(r)), excludeUserId: ctx.userId, type: "COMMENT", title: `New comment on ${title}`, body: body.slice(0, 200), link });
  if (projectId && !isInternal && !ctx.isClient) {
    // Client-visible project message: let the client's portal users know
    const p = await prisma.project.findUnique({ where: { id: projectRef }, select: { clientId: true, clientPortalEnabled: true, name: true } });
    if (p?.clientId && p.clientPortalEnabled) {
      const clientUsers = await prisma.membership.findMany({ where: { orgId: ctx.orgId, clientId: p.clientId, status: "ACTIVE", role: { isClient: true } }, select: { userId: true } });
      await notify(prisma, { orgId: ctx.orgId, userIds: clientUsers.map((c) => c.userId).filter((u) => !mentionIds.includes(u)), excludeUserId: ctx.userId, type: "COMMENT", title: `New message on ${p.name}`, body: body.slice(0, 200), link: `/portal/${ctx.org.slug}/projects/${projectRef}` });
    }
  }
  if (ctx.isClient) {
    const p = await prisma.project.findUnique({ where: { id: projectRef } });
    await notify(prisma, { orgId: ctx.orgId, userIds: [p.managerId], type: "COMMENT", title: `Client message on ${p.name}`, body: body.slice(0, 200), link: `/o/${ctx.org.slug}/projects/${p.id}/discussion` });
  }
  return c;
}

export async function deleteComment(ctx, commentId) {
  const c = await prisma.comment.findFirst({ where: { id: commentId, orgId: ctx.orgId } });
  if (!c) throw new NotFoundError();
  if (c.authorId !== ctx.userId && !hasPerm(ctx, "communication.manage")) throw new ForbiddenError();
  await prisma.comment.delete({ where: { id: c.id } });
}

// ───────── announcements ─────────
export async function postAnnouncement(ctx, data) {
  requirePerm(ctx, "communication.manage");
  let recipients;
  if (data.projectId) {
    const p = await getAccessibleProject(ctx, data.projectId, { members: true });
    recipients = [...p.members.map((m) => m.userId), p.managerId];
  } else {
    recipients = (await prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false } }, select: { userId: true } })).map((m) => m.userId);
  }
  const a = await prisma.announcement.create({ data: { ...data, orgId: ctx.orgId, authorId: ctx.userId } });
  await notify(prisma, { orgId: ctx.orgId, userIds: recipients, excludeUserId: ctx.userId, type: "ANNOUNCEMENT", title: `Announcement: ${a.title}`, body: a.body.slice(0, 200), link: `/o/${ctx.org.slug}/communication` });
  return a;
}

export async function deleteAnnouncement(ctx, id) {
  requirePerm(ctx, "communication.manage");
  const n = await prisma.announcement.deleteMany({ where: { id, orgId: ctx.orgId } });
  if (!n.count) throw new NotFoundError();
}

// ───────── meetings, action items, decisions ─────────
export async function saveMeeting(ctx, data) {
  requirePerm(ctx, "communication.manage");
  if (data.projectId) await getAccessibleProject(ctx, data.projectId);
  for (const u of data.attendeeIds) await assertMember(ctx, u, { allowClient: true });
  const payload = { projectId: data.projectId, title: data.title, date: data.date, attendeeIds: data.attendeeIds, notes: data.notes };
  if (data.id) {
    const m = await prisma.meeting.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
    if (!m) throw new NotFoundError();
    return prisma.meeting.update({ where: { id: m.id }, data: payload });
  }
  const m = await prisma.meeting.create({ data: { ...payload, orgId: ctx.orgId, createdById: ctx.userId } });
  await notify(prisma, { orgId: ctx.orgId, userIds: data.attendeeIds, excludeUserId: ctx.userId, type: "PROJECT", title: `Meeting notes: ${m.title}`, link: `/o/${ctx.org.slug}/communication/meetings/${m.id}` });
  return m;
}

export async function addActionItem(ctx, data) {
  requirePerm(ctx, "communication.manage");
  const meeting = await prisma.meeting.findFirst({ where: { id: data.meetingId, orgId: ctx.orgId } });
  if (!meeting) throw new NotFoundError();
  if (data.assigneeId) await assertMember(ctx, data.assigneeId);
  let taskId = null;
  if (data.createTask) {
    if (!meeting.projectId) throw new AppError("Link the meeting to a project to create tasks from action items.");
    const t = await createTask(ctx, { projectId: meeting.projectId, title: data.text, description: `Action item from meeting "${meeting.title}"`, assigneeIds: data.assigneeId ? [data.assigneeId] : [], dueDate: data.dueDate, priority: "MEDIUM", labels: ["meeting"], customFields: {} });
    taskId = t.id;
  }
  const item = await prisma.meetingActionItem.create({ data: { meetingId: meeting.id, text: data.text, assigneeId: data.assigneeId, dueDate: data.dueDate, taskId } });
  if (data.assigneeId && !taskId) await notify(prisma, { orgId: ctx.orgId, userIds: [data.assigneeId], excludeUserId: ctx.userId, type: "TASK_ASSIGNED", title: `Action item: ${data.text}`, link: `/o/${ctx.org.slug}/communication/meetings/${meeting.id}` });
  return item;
}

export async function toggleActionItem(ctx, id) {
  const item = await prisma.meetingActionItem.findFirst({ where: { id, meeting: { orgId: ctx.orgId } } });
  if (!item) throw new NotFoundError();
  if (item.assigneeId !== ctx.userId && !hasPerm(ctx, "communication.manage")) throw new ForbiddenError();
  await prisma.meetingActionItem.update({ where: { id }, data: { done: !item.done } });
}

export async function recordDecision(ctx, data) {
  requirePerm(ctx, "communication.manage");
  if (data.projectId) await getAccessibleProject(ctx, data.projectId);
  if (data.meetingId && !(await prisma.meeting.findFirst({ where: { id: data.meetingId, orgId: ctx.orgId } }))) throw new NotFoundError();
  const d = await prisma.decision.create({ data: { orgId: ctx.orgId, projectId: data.projectId, meetingId: data.meetingId, title: data.title, description: data.description, rationale: data.rationale, decidedAt: data.decidedAt || new Date(), decidedById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "decision.record", entityType: "Decision", entityId: d.id, projectId: data.projectId, summary: `Decision logged: ${d.title}`, ip: ctx.ip });
  return d;
}

// ───────── notifications ─────────
export async function markNotificationsRead(ctx, ids) {
  const where = { userId: ctx.userId, orgId: ctx.orgId, readAt: null };
  if (ids?.length) where.id = { in: ids };
  await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
}
