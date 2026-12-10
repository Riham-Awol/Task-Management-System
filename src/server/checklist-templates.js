import "server-only";
import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { hasPerm, getAccessibleTask } from "@/lib/context";
import { writeAudit } from "@/lib/audit";

const MAX_ITEMS_PER_TASK = 100;

/** Templates are curated by admins and people who organize work. */
export const canManageChecklists = (ctx) => !ctx.isClient && (hasPerm(ctx, "settings.manage") || hasPerm(ctx, "task.assign"));

export async function listChecklistTemplates(ctx) {
  if (ctx.isClient) throw new ForbiddenError();
  return prisma.checklistTemplate.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" }, select: { id: true, name: true, items: true, updatedAt: true } });
}

export async function saveChecklistTemplate(ctx, data) {
  if (!canManageChecklists(ctx)) throw new ForbiddenError();
  const payload = { name: data.name, items: data.items };
  if (data.id) {
    const existing = await prisma.checklistTemplate.findFirst({ where: { id: data.id, orgId: ctx.orgId } });
    if (!existing) throw new NotFoundError();
    const row = await prisma.checklistTemplate.update({ where: { id: existing.id }, data: payload });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "checklist_template.update", entityType: "ChecklistTemplate", entityId: row.id, summary: `Updated checklist template "${row.name}" (${row.items.length} items)`, ip: ctx.ip });
    return row;
  }
  const row = await prisma.checklistTemplate.create({ data: { ...payload, orgId: ctx.orgId, createdById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "checklist_template.create", entityType: "ChecklistTemplate", entityId: row.id, summary: `Created checklist template "${row.name}" (${row.items.length} items)`, ip: ctx.ip });
  return row;
}

export async function deleteChecklistTemplate(ctx, id) {
  if (!canManageChecklists(ctx)) throw new ForbiddenError();
  const existing = await prisma.checklistTemplate.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!existing) throw new NotFoundError();
  await prisma.checklistTemplate.delete({ where: { id: existing.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "checklist_template.delete", entityType: "ChecklistTemplate", entityId: existing.id, summary: `Deleted checklist template "${existing.name}"`, ip: ctx.ip });
  return null;
}

/** Items a template would add to a checklist: skips ones already there (ignoring case and spacing). */
export function itemsToAdd(existing, templateItems) {
  const norm = (t) => t.trim().replace(/\s+/g, " ").toLowerCase();
  const have = new Set(existing.map(norm));
  const out = [];
  for (const t of templateItems) {
    const k = norm(t);
    if (!k || have.has(k)) continue;
    have.add(k);
    out.push(t.trim());
  }
  return out;
}

/** Add a template's items to a task's checklist. Anyone who can edit the task may do this. */
export async function applyChecklistTemplate(ctx, { taskId, templateId }) {
  const task = await getAccessibleTask(ctx, taskId, { assignees: true, project: true, checklist: true });
  const canEdit = hasPerm(ctx, "task.edit") || task.assignees.some((a) => a.userId === ctx.userId) || task.project.managerId === ctx.userId;
  if (!canEdit) throw new ForbiddenError();
  const template = await prisma.checklistTemplate.findFirst({ where: { id: templateId, orgId: ctx.orgId } });
  if (!template) throw new NotFoundError("Checklist template not found.");
  const add = itemsToAdd(task.checklist.map((i) => i.text), template.items);
  if (task.checklist.length + add.length > MAX_ITEMS_PER_TASK) throw new AppError(`A checklist can have at most ${MAX_ITEMS_PER_TASK} items.`);
  if (add.length) {
    await prisma.taskChecklistItem.createMany({ data: add.map((text, i) => ({ taskId: task.id, text, order: task.checklist.length + i })) });
  }
  return { added: add.length, skipped: template.items.length - add.length };
}
