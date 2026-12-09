"use server";
import { z } from "zod";
import { orgAction } from "@/lib/action";
import * as v from "@/lib/validation";
import * as projects from "@/server/projects";
import { prisma } from "@/lib/db";
import { requirePerm } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { NotFoundError } from "@/lib/errors";

export const createProjectAction = orgAction(v.projectSchema, (ctx, d) => projects.createProject(ctx, d).then((p) => ({ id: p.id })));
export const updateProjectAction = orgAction(v.projectSchema, (ctx, d) => projects.updateProject(ctx, d).then((p) => ({ id: p.id })));
export const archiveProjectAction = orgAction(z.object({ id: v.id, archive: z.boolean() }), (ctx, d) => projects.archiveProject(ctx, d.id, d.archive));
export const deleteProjectAction = orgAction(z.object({ id: v.id, confirmName: z.string().max(200) }), (ctx, d) => projects.deleteProject(ctx, d.id, d.confirmName));
export const saveAsTemplateAction = orgAction(z.object({ id: v.id, name: v.optStr(100) }), (ctx, d) => projects.saveProjectAsTemplate(ctx, d.id, d.name).then((t) => ({ id: t.id })));

// Clients
export const saveClientAction = orgAction(v.clientSchema, async (ctx, d) => {
  requirePerm(ctx, "client.manage");
  const { id, ...data } = d;
  if (id) {
    const c = await prisma.client.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!c) throw new NotFoundError();
    await prisma.client.update({ where: { id }, data });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "client.update", entityType: "Client", entityId: id, summary: `Updated client ${data.name}`, ip: ctx.ip });
    return { id };
  }
  const c = await prisma.client.create({ data: { ...data, orgId: ctx.orgId, createdById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "client.create", entityType: "Client", entityId: c.id, summary: `Created client ${data.name}`, ip: ctx.ip });
  return { id: c.id };
});
export const archiveClientAction = orgAction(z.object({ id: v.id, archive: z.boolean() }), async (ctx, d) => {
  requirePerm(ctx, "client.manage");
  const n = await prisma.client.updateMany({ where: { id: d.id, orgId: ctx.orgId }, data: { archivedAt: d.archive ? new Date() : null } });
  if (!n.count) throw new NotFoundError();
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: d.archive ? "client.archive" : "client.restore", entityType: "Client", entityId: d.id, summary: `${d.archive ? "Archived" : "Restored"} client`, ip: ctx.ip });
});
