import { prisma } from "@/lib/db";
import { AppError, NotFoundError, ForbiddenError } from "@/lib/errors";
import { requirePerm, getAccessibleProject, assertMember, isProjectManager, hasPerm } from "@/lib/context";
import { writeAudit, diff } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { D } from "@/lib/calc/money";
import { PROJECT_STATUSES } from "@/lib/constants";

const AUDITED_FIELDS = ["name", "description", "type", "status", "priority", "clientId", "managerId", "startDate", "deadline", "techStack", "currency", "contractValue", "budget", "estimatedCost", "clientPortalEnabled", "clientApprovalRequired"];
const MONEY_FIELDS = ["contractValue", "budget", "estimatedCost"];

async function nextProjectCode(orgId, name, requested) {
  if (requested) {
    const code = requested.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 12);
    if (!code) throw new AppError("Invalid project code.");
    if (await prisma.project.findUnique({ where: { orgId_code: { orgId, code } } })) throw new AppError("Project code already in use.");
    return code;
  }
  const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "PRJ";
  for (let i = 1; ; i++) {
    const code = `${initials}-${String(i).padStart(2, "0")}`;
    if (!(await prisma.project.findUnique({ where: { orgId_code: { orgId, code } } }))) return code;
  }
}

async function validateRefs(ctx, data) {
  if (data.clientId && !(await prisma.client.findFirst({ where: { id: data.clientId, orgId: ctx.orgId } }))) throw new NotFoundError("Client not found.");
  if (data.managerId) await assertMember(ctx, data.managerId);
  for (const uid of data.memberIds || []) await assertMember(ctx, uid);
}

async function validateCustomFields(orgId, entity, values) {
  const defs = await prisma.customFieldDefinition.findMany({ where: { orgId, entity } });
  const out = {};
  for (const def of defs) {
    let v = values?.[def.key];
    if (v === "" || v === undefined) v = null;
    if (def.required && (v === null || v === false)) throw new AppError(`${def.label} is required.`);
    if (v === null) continue;
    if (def.type === "NUMBER" && Number.isNaN(Number(v))) throw new AppError(`${def.label} must be a number.`);
    if (def.type === "SELECT" && !def.options.includes(v)) throw new AppError(`${def.label} has an invalid option.`);
    if (def.type === "DATE" && Number.isNaN(Date.parse(v))) throw new AppError(`${def.label} must be a date.`);
    out[def.key] = def.type === "NUMBER" ? Number(v) : def.type === "CHECKBOX" ? v === true || v === "true" || v === "on" : String(v).slice(0, 1000);
  }
  return out;
}
export { validateCustomFields };

export async function createProject(ctx, data) {
  requirePerm(ctx, "project.create");
  await validateRefs(ctx, data);
  const code = await nextProjectCode(ctx.orgId, data.name, data.code);
  const customFields = await validateCustomFields(ctx.orgId, "PROJECT", data.customFields);
  let template = null;
  if (data.templateId) {
    template = await prisma.projectTemplate.findFirst({ where: { id: data.templateId, orgId: ctx.orgId } });
    if (!template) throw new NotFoundError("Template not found.");
  }
  if (!hasPerm(ctx, "finance.manage") && [data.contractValue, data.budget, data.estimatedCost].some((v) => Number(v) > 0)) throw new ForbiddenError("Only finance managers can set contract value, budget or estimated cost.");
  const memberIds = [...new Set([...(data.memberIds || []), data.managerId].filter(Boolean))];
  const project = await prisma.$transaction(async (tx) => {
    const p = await tx.project.create({
      data: {
        orgId: ctx.orgId, code, name: data.name, description: data.description, type: data.type, status: data.status, priority: data.priority,
        clientId: data.clientId, managerId: data.managerId, startDate: data.startDate, deadline: data.deadline, techStack: data.techStack,
        currency: data.currency, contractValue: data.contractValue, budget: data.budget, estimatedCost: data.estimatedCost,
        documentation: data.documentation, clientPortalEnabled: data.clientPortalEnabled, clientApprovalRequired: data.clientApprovalRequired,
        customFields, createdById: ctx.userId,
        members: { create: memberIds.map((userId) => ({ userId })) },
      },
    });
    if (template) await applyTemplate(tx, ctx, p, template);
    await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "project.create", entityType: "Project", entityId: p.id, projectId: p.id, summary: `Created project ${p.code} ${p.name}${template ? ` from template "${template.name}"` : ""}`, after: pick(p, AUDITED_FIELDS), ip: ctx.ip });
    return p;
  });
  await notify(prisma, { orgId: ctx.orgId, userIds: memberIds, excludeUserId: ctx.userId, type: "PROJECT", title: `You were added to project ${project.name}`, link: `/o/${ctx.org.slug}/projects/${project.id}` });
  return project;
}

/** Instantiate milestones + tasks from a template, offsetting dates from the project start. */
async function applyTemplate(tx, ctx, project, template) {
  const data = template.data || {};
  const start = project.startDate || new Date();
  const addDays = (n) => (n === undefined || n === null ? null : new Date(start.getTime() + Number(n) * 86400000));
  const defaultStatus = await tx.taskStatus.findFirst({ where: { orgId: ctx.orgId, isDefault: true } }) || (await tx.taskStatus.findFirst({ where: { orgId: ctx.orgId, category: "TODO" } }));
  let number = 0;
  const makeTask = (t, milestoneId) =>
    tx.task.create({
      data: {
        orgId: ctx.orgId, projectId: project.id, milestoneId, number: ++number, title: String(t.title || "Task").slice(0, 250),
        description: t.description || null, priority: ["LOW", "MEDIUM", "HIGH", "URGENT"].includes(t.priority) ? t.priority : "MEDIUM",
        statusId: defaultStatus.id, estimatedHours: t.estimatedHours ? String(t.estimatedHours) : null,
        startDate: addDays(t.offsetDays), dueDate: addDays((t.offsetDays || 0) + (t.durationDays || 5)), originalDueDate: addDays((t.offsetDays || 0) + (t.durationDays || 5)),
        labels: Array.isArray(t.labels) ? t.labels.slice(0, 10) : [], createdById: ctx.userId,
        history: { create: { type: "CREATED", actorId: ctx.userId, reason: `From template ${template.name}` } },
      },
    });
  let order = 0;
  for (const m of data.milestones || []) {
    const ms = await tx.milestone.create({
      data: {
        orgId: ctx.orgId, projectId: project.id, title: String(m.title || "Milestone").slice(0, 200), description: m.description || null,
        startDate: addDays(m.offsetDays || 0), deadline: addDays((m.offsetDays || 0) + (m.durationDays || 14)), order: order++, createdById: ctx.userId,
      },
    });
    for (const t of m.tasks || []) await makeTask(t, ms.id);
  }
  for (const t of data.tasks || []) await makeTask(t, null);
}

function pick(obj, keys) {
  const o = {};
  for (const k of keys) o[k] = obj[k] === undefined ? null : MONEY_FIELDS.includes(k) && obj[k] !== null ? String(obj[k]) : obj[k];
  return o;
}

export function canEditProject(ctx, project) {
  return hasPerm(ctx, "project.edit") || isProjectManager(ctx, project);
}

export async function updateProject(ctx, data) {
  const project = await getAccessibleProject(ctx, data.id, { members: true });
  if (!canEditProject(ctx, project)) throw new ForbiddenError();
  await validateRefs(ctx, data);
  const budgetChanged = MONEY_FIELDS.some((f) => !D(project[f]).equals(D(data[f])));
  if (budgetChanged && !hasPerm(ctx, "finance.manage")) throw new ForbiddenError("Only finance managers can change contract value, budget or estimated cost.");
  const customFields = await validateCustomFields(ctx.orgId, "PROJECT", data.customFields);
  const memberIds = [...new Set([...(data.memberIds || []), data.managerId].filter(Boolean))];
  const statusChanged = project.status !== data.status;
  const updated = await prisma.$transaction(async (tx) => {
    const p = await tx.project.update({
      where: { id: project.id },
      data: {
        name: data.name, description: data.description, type: data.type, status: data.status, priority: data.priority,
        clientId: data.clientId, managerId: data.managerId, startDate: data.startDate, deadline: data.deadline, techStack: data.techStack,
        currency: data.currency, contractValue: data.contractValue, budget: data.budget, estimatedCost: data.estimatedCost,
        documentation: data.documentation, clientPortalEnabled: data.clientPortalEnabled, clientApprovalRequired: data.clientApprovalRequired,
        customFields,
        completedAt: ["COMPLETED", "DELIVERED"].includes(data.status) ? project.completedAt || new Date() : null,
      },
    });
    // Sync members (keep manager)
    const existing = project.members.map((m) => m.userId);
    const toAdd = memberIds.filter((u) => !existing.includes(u));
    const toRemove = existing.filter((u) => !memberIds.includes(u));
    if (toAdd.length) await tx.projectMember.createMany({ data: toAdd.map((userId) => ({ projectId: p.id, userId })) });
    if (toRemove.length) await tx.projectMember.deleteMany({ where: { projectId: p.id, userId: { in: toRemove } } });
    for (const f of MONEY_FIELDS) {
      if (!D(project[f]).equals(D(data[f]))) {
        await tx.budgetChange.create({ data: { projectId: p.id, field: f, previousAmount: project[f], newAmount: data[f], reason: data.budgetChangeReason, changedById: ctx.userId } });
        await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: "project.budget_change", entityType: "Project", entityId: p.id, projectId: p.id, summary: `Changed ${f} from ${project[f]} to ${data[f]} ${p.currency}${data.budgetChangeReason ? ` — ${data.budgetChangeReason}` : ""}`, before: { [f]: String(project[f]) }, after: { [f]: data[f] }, ip: ctx.ip });
      }
    }
    const d = diff(pick(project, AUDITED_FIELDS), pick(p, AUDITED_FIELDS), AUDITED_FIELDS.filter((f) => !MONEY_FIELDS.includes(f)));
    if (d || toAdd.length || toRemove.length) {
      await writeAudit(tx, { orgId: ctx.orgId, actorId: ctx.userId, action: statusChanged ? "project.status_change" : "project.update", entityType: "Project", entityId: p.id, projectId: p.id, summary: statusChanged ? `Status ${PROJECT_STATUSES[project.status]} → ${PROJECT_STATUSES[p.status]}` : `Updated project details${toAdd.length || toRemove.length ? ` (team +${toAdd.length}/−${toRemove.length})` : ""}`, before: d?.before, after: d?.after, ip: ctx.ip });
    }
    return { p, toAdd };
  });
  if (updated.toAdd.length) await notify(prisma, { orgId: ctx.orgId, userIds: updated.toAdd, excludeUserId: ctx.userId, type: "PROJECT", title: `You were added to project ${updated.p.name}`, link: `/o/${ctx.org.slug}/projects/${project.id}` });
  if (statusChanged) {
    await notify(prisma, { orgId: ctx.orgId, userIds: memberIds, excludeUserId: ctx.userId, type: "PROJECT", title: `${updated.p.name} is now ${PROJECT_STATUSES[data.status]}`, link: `/o/${ctx.org.slug}/projects/${project.id}` });
  }
  return updated.p;
}

export async function archiveProject(ctx, projectId, archive = true) {
  requirePerm(ctx, "project.delete");
  const p = await getAccessibleProject(ctx, projectId);
  await prisma.project.update({ where: { id: p.id }, data: { archivedAt: archive ? new Date() : null } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: archive ? "project.archive" : "project.restore", entityType: "Project", entityId: p.id, projectId: p.id, summary: `${archive ? "Archived" : "Restored"} project ${p.name}`, ip: ctx.ip });
}

export async function deleteProject(ctx, projectId, confirmName) {
  requirePerm(ctx, "project.delete");
  const p = await getAccessibleProject(ctx, projectId, { _count: { select: { payments: true, invoices: true } } });
  if (confirmName !== p.name) throw new AppError("Type the project name exactly to confirm deletion.");
  if (p._count.payments || p._count.invoices) throw new AppError("Projects with financial records cannot be deleted. Archive it instead.");
  await prisma.project.delete({ where: { id: p.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "project.delete", entityType: "Project", entityId: p.id, summary: `Deleted project ${p.code} ${p.name}`, before: pick(p, AUDITED_FIELDS), ip: ctx.ip });
}

export async function saveProjectAsTemplate(ctx, projectId, name) {
  requirePerm(ctx, "project.create");
  const p = await getAccessibleProject(ctx, projectId, {
    milestones: { orderBy: { order: "asc" }, include: { tasks: { where: { parentId: null } } } },
    tasks: { where: { milestoneId: null, parentId: null } },
  });
  const start = p.startDate || p.createdAt;
  const off = (d) => (d ? Math.max(0, Math.round((new Date(d) - start) / 86400000)) : 0);
  const tdef = (t) => ({ title: t.title, priority: t.priority, estimatedHours: t.estimatedHours ? Number(t.estimatedHours) : null, offsetDays: off(t.startDate || t.createdAt), durationDays: t.dueDate ? Math.max(1, off(t.dueDate) - off(t.startDate || t.createdAt)) : 5, labels: t.labels });
  const data = {
    milestones: p.milestones.map((m) => ({ title: m.title, description: m.description, offsetDays: off(m.startDate), durationDays: m.deadline ? Math.max(1, off(m.deadline) - off(m.startDate)) : 14, tasks: m.tasks.map(tdef) })),
    tasks: p.tasks.map(tdef),
  };
  return prisma.projectTemplate.create({ data: { orgId: ctx.orgId, name: name || `${p.name} template`, type: p.type, description: `Created from ${p.code}`, data } });
}
