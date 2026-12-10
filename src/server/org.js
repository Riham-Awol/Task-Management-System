import { prisma } from "@/lib/db";
import { brandedEmail } from "@/lib/email-template";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { requirePerm } from "@/lib/context";
import { writeAudit, diff } from "@/lib/audit";
import { randomToken, sha256 } from "@/lib/auth/crypto";
import { sendEmail, appUrl } from "@/lib/email";
import { sanitizePermissions } from "@/lib/permissions";
import { slugify } from "@/server/auth";

// ───────── settings ─────────
export async function updateOrgSettings(ctx, data) {
  requirePerm(ctx, "settings.manage");
  const before = ctx.org;
  const org = await prisma.organization.update({ where: { id: ctx.orgId }, data });
  const d = diff(before, org, Object.keys(data));
  if (d) await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "org.settings", entityType: "Organization", entityId: ctx.orgId, summary: "Updated organization settings", ...d, ip: ctx.ip });
  return org;
}

export async function updateWorkflowSettings(ctx, data) {
  requirePerm(ctx, "settings.manage");
  if (data.requireMfa && !ctx.user.mfaEnabledAt) throw new AppError("Turn on two-factor authentication for your own account (Account → Two-factor authentication) before requiring it for everyone.");
  const settings = { ...(ctx.org.settings || {}), ...data };
  await prisma.organization.update({ where: { id: ctx.orgId }, data: { settings } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "org.workflows", entityType: "Organization", entityId: ctx.orgId, summary: "Updated approval workflows and alert thresholds", before: ctx.org.settings, after: settings, ip: ctx.ip });
}

// ───────── members & invitations ─────────
export async function listMembers(ctx) {
  return prisma.membership.findMany({
    where: { orgId: ctx.orgId },
    include: { user: true, role: true, department: true, client: true },
    orderBy: { joinedAt: "asc" },
  });
}

export async function staffMembers(orgId) {
  return prisma.membership.findMany({
    where: { orgId, status: "ACTIVE", role: { isClient: false } },
    include: { user: { select: { id: true, name: true, email: true, avatarColor: true } }, department: true },
    orderBy: { user: { name: "asc" } },
  });
}

export async function inviteMember(ctx, { email, roleId, clientId }) {
  requirePerm(ctx, "member.manage");
  const role = await prisma.role.findFirst({ where: { id: roleId, orgId: ctx.orgId } });
  if (!role) throw new NotFoundError("Role not found.");
  if (role.key === "OWNER" && ctx.role.key !== "OWNER") throw new ForbiddenError("Only owners can invite owners.");
  if (role.isClient) {
    if (!clientId) throw new AppError("Choose the client this portal user belongs to.");
    const client = await prisma.client.findFirst({ where: { id: clientId, orgId: ctx.orgId } });
    if (!client) throw new NotFoundError("Client not found.");
  }
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    const m = await prisma.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId: existingUser.id } } });
    if (m) throw new AppError("This person is already a member.");
  }
  const token = randomToken(32);
  await prisma.invitation.updateMany({ where: { orgId: ctx.orgId, email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  const inv = await prisma.invitation.create({
    data: { orgId: ctx.orgId, email, roleId, clientId: role.isClient ? clientId : null, tokenHash: sha256(token), invitedById: ctx.userId, expiresAt: new Date(Date.now() + 7 * 86400000) },
  });
  const link = appUrl(`/invite/${token}`);
  const mail = brandedEmail({
    heading: `Join ${ctx.org.name} on TaskFlow`,
    preheader: `${ctx.user.name} invited you to join ${ctx.org.name}.`,
    paragraphs: [`${ctx.user.name} invited you to join ${ctx.org.name} on TaskFlow.`],
    details: [{ label: "Organization", value: ctx.org.name }, { label: "Role", value: role.name + (role.isClient ? " (client portal)" : "") }, { label: "Invited email", value: email }],
    action: { label: "Accept invitation", url: link },
    footnote: "This invitation expires in 7 days. If you weren't expecting it, you can ignore this email.",
  });
  await sendEmail({ to: email, subject: `You're invited to ${ctx.org.name} on TaskFlow`, ...mail });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "member.invite", entityType: "Invitation", entityId: inv.id, summary: `Invited ${email} as ${role.name}`, ip: ctx.ip });
  return { id: inv.id, link };
}

export async function revokeInvitation(ctx, invitationId) {
  requirePerm(ctx, "member.manage");
  const inv = await prisma.invitation.findFirst({ where: { id: invitationId, orgId: ctx.orgId } });
  if (!inv) throw new NotFoundError();
  await prisma.invitation.update({ where: { id: inv.id }, data: { revokedAt: new Date() } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "member.invite_revoke", entityType: "Invitation", entityId: inv.id, summary: `Revoked invitation for ${inv.email}`, ip: ctx.ip });
}

export async function updateMember(ctx, data) {
  requirePerm(ctx, "member.manage");
  const m = await prisma.membership.findFirst({ where: { id: data.membershipId, orgId: ctx.orgId }, include: { role: true, user: true } });
  if (!m) throw new NotFoundError("Member not found.");
  const role = await prisma.role.findFirst({ where: { id: data.roleId, orgId: ctx.orgId } });
  if (!role) throw new NotFoundError("Role not found.");
  const touchesOwner = m.role.key === "OWNER" || role.key === "OWNER";
  if (touchesOwner && ctx.role.key !== "OWNER") throw new ForbiddenError("Only owners can change owner roles.");
  if (m.role.key === "OWNER" && (role.key !== "OWNER" || data.status !== "ACTIVE")) {
    const owners = await prisma.membership.count({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { key: "OWNER" } } });
    if (owners <= 1) throw new AppError("The organization must keep at least one active owner.");
  }
  if (m.userId === ctx.userId && data.status !== "ACTIVE") throw new AppError("You cannot suspend yourself.");
  if (data.departmentId && !(await prisma.department.findFirst({ where: { id: data.departmentId, orgId: ctx.orgId } }))) throw new NotFoundError("Department not found.");
  if (data.clientId && !(await prisma.client.findFirst({ where: { id: data.clientId, orgId: ctx.orgId } }))) throw new NotFoundError("Client not found.");
  const updated = await prisma.membership.update({
    where: { id: m.id },
    data: { roleId: role.id, departmentId: data.departmentId, clientId: role.isClient ? data.clientId : null, jobTitle: data.jobTitle, weeklyCapacityHours: data.weeklyCapacityHours, status: data.status },
  });
  await writeAudit(prisma, {
    orgId: ctx.orgId, actorId: ctx.userId, action: "member.update", entityType: "Membership", entityId: m.id,
    summary: `Updated ${m.user.name}: role ${m.role.name} → ${role.name}, status ${data.status}`,
    before: { role: m.role.key, status: m.status, departmentId: m.departmentId, weeklyCapacityHours: m.weeklyCapacityHours },
    after: { role: role.key, status: data.status, departmentId: data.departmentId, weeklyCapacityHours: data.weeklyCapacityHours }, ip: ctx.ip,
  });
  return updated;
}

export async function removeMember(ctx, membershipId) {
  requirePerm(ctx, "member.manage");
  const m = await prisma.membership.findFirst({ where: { id: membershipId, orgId: ctx.orgId }, include: { role: true, user: true } });
  if (!m) throw new NotFoundError();
  if (m.userId === ctx.userId) throw new AppError("You cannot remove yourself.");
  if (m.role.key === "OWNER") {
    if (ctx.role.key !== "OWNER") throw new ForbiddenError();
    const owners = await prisma.membership.count({ where: { orgId: ctx.orgId, role: { key: "OWNER" } } });
    if (owners <= 1) throw new AppError("The organization must keep at least one owner.");
  }
  await prisma.$transaction([
    prisma.projectMember.deleteMany({ where: { userId: m.userId, project: { orgId: ctx.orgId } } }),
    prisma.membership.delete({ where: { id: m.id } }),
  ]);
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "member.remove", entityType: "Membership", entityId: m.id, summary: `Removed ${m.user.name} (${m.user.email})`, ip: ctx.ip });
}

// ───────── roles ─────────
export async function saveRole(ctx, { id, name, description, permissions }) {
  requirePerm(ctx, "role.manage");
  const perms = sanitizePermissions(permissions);
  if (id) {
    const role = await prisma.role.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!role) throw new NotFoundError();
    if (role.key === "OWNER") throw new AppError("The Owner role always has every permission.");
    if (role.isClient && perms.length) throw new AppError("The client role is limited to the client portal.");
    const updated = await prisma.role.update({ where: { id }, data: { name, description, permissions: perms } });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "role.update", entityType: "Role", entityId: id, summary: `Updated role ${name}`, before: { permissions: role.permissions }, after: { permissions: perms }, ip: ctx.ip });
    return updated;
  }
  const key = `CUSTOM_${slugify(name).toUpperCase().replace(/-/g, "_")}`;
  if (await prisma.role.findUnique({ where: { orgId_key: { orgId: ctx.orgId, key } } })) throw new AppError("A role with this name already exists.");
  const role = await prisma.role.create({ data: { orgId: ctx.orgId, key, name, description, permissions: perms } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "role.create", entityType: "Role", entityId: role.id, summary: `Created custom role ${name}`, after: { permissions: perms }, ip: ctx.ip });
  return role;
}

export async function deleteRole(ctx, roleId) {
  requirePerm(ctx, "role.manage");
  const role = await prisma.role.findFirst({ where: { id: roleId, orgId: ctx.orgId }, include: { _count: { select: { memberships: true } } } });
  if (!role) throw new NotFoundError();
  if (role.isSystem) throw new AppError("Default roles cannot be deleted.");
  if (role._count.memberships) throw new AppError("Reassign members before deleting this role.");
  await prisma.role.delete({ where: { id: role.id } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "role.delete", entityType: "Role", entityId: role.id, summary: `Deleted role ${role.name}`, ip: ctx.ip });
}

// ───────── simple org-level catalogues ─────────
async function upsertScoped(ctx, model, id, data, label) {
  requirePerm(ctx, "settings.manage");
  if (id) {
    const existing = await prisma[model].findFirst({ where: { id, orgId: ctx.orgId } });
    if (!existing) throw new NotFoundError();
    const r = await prisma[model].update({ where: { id }, data });
    await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: `${model}.update`, entityType: model, entityId: id, summary: `Updated ${label} ${data.name || data.label || ""}`.trim(), ip: ctx.ip });
    return r;
  }
  const r = await prisma[model].create({ data: { ...data, orgId: ctx.orgId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: `${model}.create`, entityType: model, entityId: r.id, summary: `Created ${label} ${data.name || data.label || ""}`.trim(), ip: ctx.ip });
  return r;
}

export const saveDepartment = (ctx, { id, name }) => upsertScoped(ctx, "department", id, { name }, "department");
export async function deleteDepartment(ctx, id) {
  requirePerm(ctx, "settings.manage");
  const n = await prisma.department.deleteMany({ where: { id, orgId: ctx.orgId } });
  if (!n.count) throw new NotFoundError();
}

export async function saveTaskStatus(ctx, { id, name, color, category, order }) {
  return upsertScoped(ctx, "taskStatus", id, { name, color, category, order }, "task status");
}
export async function deleteTaskStatus(ctx, id) {
  requirePerm(ctx, "settings.manage");
  const st = await prisma.taskStatus.findFirst({ where: { id, orgId: ctx.orgId }, include: { _count: { select: { tasks: true } } } });
  if (!st) throw new NotFoundError();
  if (st._count.tasks) throw new AppError("Move tasks out of this status before deleting it.");
  const sameCat = await prisma.taskStatus.count({ where: { orgId: ctx.orgId, category: st.category } });
  if (["TODO", "DONE"].includes(st.category) && sameCat <= 1) throw new AppError("Keep at least one To-do and one Done status.");
  await prisma.taskStatus.delete({ where: { id } });
}
export async function setDefaultTaskStatus(ctx, id) {
  requirePerm(ctx, "settings.manage");
  const st = await prisma.taskStatus.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!st || st.category !== "TODO") throw new AppError("The default status must be a To-do status.");
  await prisma.$transaction([
    prisma.taskStatus.updateMany({ where: { orgId: ctx.orgId }, data: { isDefault: false } }),
    prisma.taskStatus.update({ where: { id }, data: { isDefault: true } }),
  ]);
}

export async function saveCustomField(ctx, { id, entity, label, type, options, required }) {
  const key = slugify(label).replace(/-/g, "_");
  if (type === "SELECT" && !options.length) throw new AppError("Select fields need at least one option.");
  return upsertScoped(ctx, "customFieldDefinition", id, { entity, label, key, type, options, required }, "custom field");
}
export async function deleteCustomField(ctx, id) {
  requirePerm(ctx, "settings.manage");
  const n = await prisma.customFieldDefinition.deleteMany({ where: { id, orgId: ctx.orgId } });
  if (!n.count) throw new NotFoundError();
}

export async function saveExpenseCategory(ctx, { id, name }) {
  return upsertScoped(ctx, "expenseCategory", id, id ? { name } : { name, key: `${slugify(name)}-${Date.now().toString(36)}` }, "expense category");
}
export async function toggleExpenseCategory(ctx, id) {
  requirePerm(ctx, "settings.manage");
  const c = await prisma.expenseCategory.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!c) throw new NotFoundError();
  await prisma.expenseCategory.update({ where: { id }, data: { archived: !c.archived } });
}

export async function addExchangeRate(ctx, { currency, rateToBase, effectiveDate }) {
  requirePerm(ctx, "finance.manage");
  if (currency === ctx.org.baseCurrency) throw new AppError("The base currency always has a rate of 1.");
  const r = await prisma.exchangeRate.create({ data: { orgId: ctx.orgId, currency, rateToBase, effectiveDate, createdById: ctx.userId } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, action: "rate.create", entityType: "ExchangeRate", entityId: r.id, summary: `Set 1 ${currency} = ${rateToBase} ${ctx.org.baseCurrency} from ${effectiveDate.toISOString().slice(0, 10)}`, ip: ctx.ip });
  return r;
}

/** Latest manually configured rate per currency (effective on or before `asOf`). */
export async function getRates(orgId, asOf = new Date()) {
  const rows = await prisma.exchangeRate.findMany({ where: { orgId, effectiveDate: { lte: asOf } }, orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }] });
  const rates = {};
  for (const r of rows) if (!(r.currency in rates)) rates[r.currency] = r.rateToBase.toString();
  return rates;
}

// ───────── templates ─────────
export async function saveTemplate(ctx, { id, name, description, type, data }) {
  requirePerm(ctx, "project.create");
  let parsed;
  try {
    parsed = JSON.parse(data || "{}");
  } catch {
    throw new AppError("Template structure must be valid JSON.");
  }
  if (parsed.milestones && !Array.isArray(parsed.milestones)) throw new AppError("`milestones` must be an array.");
  if (parsed.tasks && !Array.isArray(parsed.tasks)) throw new AppError("`tasks` must be an array.");
  const payload = { name, description, type, data: parsed };
  if (id) {
    const t = await prisma.projectTemplate.findFirst({ where: { id, orgId: ctx.orgId } });
    if (!t) throw new NotFoundError();
    return prisma.projectTemplate.update({ where: { id }, data: payload });
  }
  return prisma.projectTemplate.create({ data: { ...payload, orgId: ctx.orgId } });
}
export async function deleteTemplate(ctx, id) {
  requirePerm(ctx, "project.create");
  const n = await prisma.projectTemplate.deleteMany({ where: { id, orgId: ctx.orgId } });
  if (!n.count) throw new NotFoundError();
}

// ───────── personal preferences ─────────
export async function updateNotificationPrefs(ctx, prefs) {
  const clean = {};
  for (const [k, v] of Object.entries(prefs || {})) clean[k] = { inApp: v?.inApp !== false, email: v?.email === true };
  await prisma.membership.update({ where: { id: ctx.membership.id }, data: { notificationPrefs: clean } });
}

export async function updateDashboardWidgets(ctx, widgets) {
  await prisma.membership.update({ where: { id: ctx.membership.id }, data: { dashboardWidgets: widgets } });
}
