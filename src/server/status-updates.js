import "server-only";
import { prisma } from "@/lib/db";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { getAccessibleProject, hasPerm, projectScope } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { STATUS_UPDATE_STATES } from "@/lib/constants";

/** Project leads (managers, editors, milestone managers) post and maintain status updates. */
export function canPostStatusUpdate(ctx, project) {
  return !ctx.isClient && (hasPerm(ctx, "project.edit") || hasPerm(ctx, "milestone.manage") || project.managerId === ctx.userId);
}

/** Days since the latest update; null when there is none. Used for the "update is due" nudge. */
export function daysSinceUpdate(latest, now = new Date()) {
  if (!latest) return null;
  return Math.floor((now.getTime() - new Date(latest.createdAt).getTime()) / 86400000);
}

export const STALE_AFTER_DAYS = 7;

export async function listStatusUpdates(ctx, projectId, { take = 50 } = {}) {
  const project = await getAccessibleProject(ctx, projectId);
  const where = { projectId: project.id, ...(ctx.isClient ? { sharedWithClient: true } : {}) };
  return prisma.projectStatusUpdate.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, state: true, summary: true, highlights: true, blockers: true, nextSteps: true, sharedWithClient: true, createdAt: true, updatedAt: true, authorId: true, author: { select: { name: true, avatarColor: true } } },
  });
}

export async function saveStatusUpdate(ctx, data) {
  const project = await getAccessibleProject(ctx, data.projectId);
  if (!canPostStatusUpdate(ctx, project)) throw new ForbiddenError();
  const payload = { state: data.state, summary: data.summary, highlights: data.highlights || null, blockers: data.blockers || null, nextSteps: data.nextSteps || null, sharedWithClient: !!data.sharedWithClient };
  const label = STATUS_UPDATE_STATES[data.state];

  if (data.id) {
    const existing = await prisma.projectStatusUpdate.findFirst({ where: { id: data.id, orgId: ctx.orgId, projectId: project.id } });
    if (!existing) throw new NotFoundError();
    const updated = await prisma.projectStatusUpdate.update({ where: { id: existing.id }, data: payload });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "status_update.edit", entityType: "ProjectStatusUpdate", entityId: existing.id, projectId: project.id, summary: `Edited a status update (${label})${payload.sharedWithClient && !existing.sharedWithClient ? ", now shared with the client" : ""}`, ip: ctx.ip });
    if (payload.sharedWithClient && !existing.sharedWithClient) await notifyClient(ctx, project, label);
    return updated;
  }

  const created = await prisma.projectStatusUpdate.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, authorId: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "status_update.post", entityType: "ProjectStatusUpdate", entityId: created.id, projectId: project.id, summary: `Posted a status update: ${label}${payload.sharedWithClient ? " (shared with client)" : ""}`, ip: ctx.ip });

  const members = await prisma.projectMember.findMany({ where: { projectId: project.id }, select: { userId: true } });
  await notify(prisma, {
    orgId: ctx.orgId,
    userIds: [...members.map((m) => m.userId), project.managerId],
    excludeUserId: ctx.userId,
    type: "PROJECT",
    title: `${project.name}: ${label}`,
    body: data.summary.slice(0, 280),
    link: `/o/${ctx.org.slug}/projects/${project.id}/updates`,
  });
  if (payload.sharedWithClient) await notifyClient(ctx, project, label);
  return created;
}

/** Tell the client's portal users, but only when the project is actually visible in their portal. */
async function notifyClient(ctx, project, label) {
  if (!project.clientId || !project.clientPortalEnabled) return;
  const clientUsers = await prisma.membership.findMany({ where: { orgId: ctx.orgId, clientId: project.clientId, status: "ACTIVE", role: { isClient: true } }, select: { userId: true } });
  if (!clientUsers.length) return;
  await notify(prisma, { orgId: ctx.orgId, userIds: clientUsers.map((m) => m.userId), type: "PROJECT", title: `Project update: ${project.name}`, body: label, link: `/portal/${ctx.org.slug}/projects/${project.id}` });
}

export async function deleteStatusUpdate(ctx, id) {
  const existing = await prisma.projectStatusUpdate.findFirst({ where: { id, orgId: ctx.orgId, project: projectScope(ctx) }, include: { project: true } });
  if (!existing) throw new NotFoundError();
  if (!canPostStatusUpdate(ctx, existing.project)) throw new ForbiddenError();
  await prisma.projectStatusUpdate.delete({ where: { id: existing.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "status_update.delete", entityType: "ProjectStatusUpdate", entityId: existing.id, projectId: existing.projectId, summary: `Deleted a status update from ${existing.createdAt.toISOString().slice(0, 10)} (${STATUS_UPDATE_STATES[existing.state]})`, ip: ctx.ip });
  return null;
}
