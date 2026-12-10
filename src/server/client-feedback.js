import "server-only";
import { prisma } from "@/lib/db";
import { ForbiddenError } from "@/lib/errors";
import { getAccessibleProject, hasPerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { canPostStatusUpdate } from "@/server/status-updates";
import { summarizeRatings, editableUntil, FEEDBACK_WINDOW_DAYS, SUMMARY_DAYS } from "@/lib/calc/feedback";

/**
 * Client satisfaction pulse. Portal users rate a shared project 1–5 with an optional comment.
 * Within FEEDBACK_WINDOW_DAYS a new submission replaces the person's last one, so the numbers
 * reflect people, not how often someone clicks. Ratings are about the project, never about an
 * individual team member, and only project leads and client managers see them.
 */
export function canSeeFeedback(ctx, project) {
  return !ctx.isClient && (canPostStatusUpdate(ctx, project) || hasPerm(ctx, "client.manage"));
}

const windowStart = () => new Date(Date.now() - FEEDBACK_WINDOW_DAYS * 86400000);

export async function myFeedback(ctx, projectId) {
  if (!ctx.isClient) throw new ForbiddenError();
  const project = await getAccessibleProject(ctx, projectId);
  const row = await prisma.clientFeedback.findFirst({ where: { projectId: project.id, authorId: ctx.userId }, orderBy: { createdAt: "desc" }, select: { id: true, rating: true, comment: true, createdAt: true } });
  if (!row) return null;
  const until = editableUntil(row.createdAt);
  return { ...row, editableUntil: until, current: until > new Date() };
}

export async function submitFeedback(ctx, data) {
  if (!ctx.isClient) throw new ForbiddenError("Only client portal users can rate a project.");
  const project = await getAccessibleProject(ctx, data.projectId); // client scope: own, portal-enabled projects only
  const payload = { rating: data.rating, comment: data.comment || null };
  const existing = await prisma.clientFeedback.findFirst({ where: { projectId: project.id, authorId: ctx.userId, createdAt: { gte: windowStart() } }, orderBy: { createdAt: "desc" } });
  const row = existing
    ? await prisma.clientFeedback.update({ where: { id: existing.id }, data: payload })
    : await prisma.clientFeedback.create({ data: { ...payload, orgId: ctx.orgId, projectId: project.id, authorId: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: existing ? "client_feedback.update" : "client_feedback.submit", entityType: "ClientFeedback", entityId: row.id, projectId: project.id, summary: `${existing ? "Changed their rating to" : "Rated the project"} ${data.rating}/5`, ip: ctx.ip });
  if (project.managerId) {
    await notify(prisma, { orgId: ctx.orgId, userIds: [project.managerId], type: "PROJECT", title: `Client feedback on ${project.name}: ${data.rating}/5`, body: data.comment ? data.comment.slice(0, 280) : "No comment", link: `/o/${ctx.org.slug}/projects/${project.id}` });
  }
  return { id: row.id, updated: !!existing };
}

/** Internal summary for the project overview; null when the viewer may not see feedback. */
export async function feedbackSummary(ctx, project, now = new Date()) {
  if (!canSeeFeedback(ctx, project)) return null;
  const rows = await prisma.clientFeedback.findMany({
    where: { orgId: ctx.orgId, projectId: project.id, createdAt: { gte: new Date(now.getTime() - 2 * SUMMARY_DAYS * 86400000) } },
    orderBy: { createdAt: "desc" },
    select: { id: true, rating: true, comment: true, createdAt: true, updatedAt: true, author: { select: { name: true } } },
  });
  return { ...summarizeRatings(rows, now), recent: rows.slice(0, 5) };
}
