import "server-only";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { hasPerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { cleanViewQuery } from "@/lib/view-query";

const MAX_PER_PERSON = 30;

/** Sharing a view with everyone is for people who organize others' work. */
export const canShareViews = (ctx) => hasPerm(ctx, "task.assign") || hasPerm(ctx, "project.edit");

function requireStaff(ctx) {
  if (ctx.isClient) throw new ForbiddenError();
}

export async function listSavedViews(ctx) {
  requireStaff(ctx);
  const rows = await prisma.savedView.findMany({
    where: { orgId: ctx.orgId, OR: [{ ownerId: ctx.userId }, { shared: true }] },
    select: { id: true, name: true, query: true, shared: true, ownerId: true, owner: { select: { name: true } } },
    orderBy: [{ shared: "asc" }, { name: "asc" }],
  });
  return rows.map((r) => ({ ...r, mine: r.ownerId === ctx.userId, canEdit: r.ownerId === ctx.userId || (r.shared && hasPerm(ctx, "settings.manage")) }));
}

export async function saveView(ctx, data) {
  requireStaff(ctx);
  const query = cleanViewQuery(data.query);
  if (!query) throw new AppError("Pick at least one filter before saving a view.");
  if (data.shared && !canShareViews(ctx)) throw new ForbiddenError("Only team leads can share views with everyone.");
  const payload = { name: data.name, query, shared: !!data.shared };

  if (data.id) {
    const existing = await prisma.savedView.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
    if (!existing) throw new NotFoundError();
    if (existing.ownerId !== ctx.userId && !(existing.shared && hasPerm(ctx, "settings.manage"))) throw new ForbiddenError();
    return prisma.savedView.update({ where: { id: existing.id }, data: payload });
  }
  const count = await prisma.savedView.count({ where: { orgId: ctx.orgId, ownerId: ctx.userId } });
  if (count >= MAX_PER_PERSON) throw new AppError(`You can keep up to ${MAX_PER_PERSON} saved views. Delete one first.`);
  const row = await prisma.savedView.create({ data: { ...payload, orgId: ctx.orgId, ownerId: ctx.userId } });
  if (row.shared) await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "saved_view.share", entityType: "SavedView", entityId: row.id, summary: `Shared the task view "${row.name}" with everyone`, ip: ctx.ip });
  return row;
}

export async function deleteView(ctx, id) {
  requireStaff(ctx);
  const existing = await prisma.savedView.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!existing) throw new NotFoundError();
  if (existing.ownerId !== ctx.userId && !(existing.shared && hasPerm(ctx, "settings.manage"))) throw new ForbiddenError();
  await prisma.savedView.delete({ where: { id: existing.id } });
  if (existing.shared) await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "saved_view.delete", entityType: "SavedView", entityId: existing.id, summary: `Deleted the shared task view "${existing.name}"`, ip: ctx.ip });
  return null;
}
