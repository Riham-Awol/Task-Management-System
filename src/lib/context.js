import { prisma } from "@/lib/db";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { DEFAULT_ORG_SETTINGS } from "@/lib/constants";
import { ALL_PERMISSIONS } from "@/lib/permissions";

/**
 * Build the authorization context for a user inside an organization.
 * Pure DB lookup (no cookies) so it can be used by tests and background jobs.
 * Returns null when the user is not an active member.
 */
export async function loadOrgContext(userId, orgSlugOrId, { byId = false } = {}) {
  const org = await prisma.organization.findUnique({ where: byId ? { id: orgSlugOrId } : { slug: orgSlugOrId } });
  if (!org) return null;
  const membership = await prisma.membership.findUnique({
    where: { orgId_userId: { orgId: org.id, userId } },
    include: { role: true, user: true },
  });
  if (!membership || membership.status !== "ACTIVE" || membership.user.disabledAt) return null;
  // The owner always holds every permission, including those added by later modules.
  const perms = new Set(membership.role.key === "OWNER" ? ALL_PERMISSIONS : membership.role.permissions);
  return {
    user: membership.user,
    userId,
    org,
    orgId: org.id,
    settings: { ...DEFAULT_ORG_SETTINGS, ...(org.settings || {}) },
    membership,
    role: membership.role,
    perms,
    isClient: membership.role.isClient,
    clientId: membership.clientId,
    suspended: !!org.suspendedAt,
  };
}

export function hasPerm(ctx, perm) {
  return ctx.perms.has(perm);
}

export function requirePerm(ctx, ...perms) {
  for (const p of perms) if (!ctx.perms.has(p)) throw new ForbiddenError();
}

export function requireAnyPerm(ctx, ...perms) {
  if (!perms.some((p) => ctx.perms.has(p))) throw new ForbiddenError();
}

export function requireStaff(ctx) {
  if (ctx.isClient) throw new ForbiddenError();
}

/** Prisma `where` clause for projects the context may see. Always tenant-scoped. */
export function projectScope(ctx, extra = {}) {
  const base = { orgId: ctx.orgId, ...extra };
  if (ctx.isClient) {
    if (!ctx.clientId) return { ...base, id: "__none__" };
    return { ...base, clientId: ctx.clientId, clientPortalEnabled: true };
  }
  if (ctx.perms.has("project.view_all")) return base;
  if (ctx.perms.has("project.view")) {
    return { ...base, OR: [{ managerId: ctx.userId }, { members: { some: { userId: ctx.userId } } }] };
  }
  return { ...base, id: "__none__" };
}

/** Load a project the context can see, or throw NotFound (never leak existence). */
export async function getAccessibleProject(ctx, projectId, include) {
  if (!projectId) throw new NotFoundError("Project not found.");
  const project = await prisma.project.findFirst({ where: projectScope(ctx, { id: projectId }), include });
  if (!project) throw new NotFoundError("Project not found.");
  return project;
}

/** Project managers have elevated rights on the projects they manage. */
export function isProjectManager(ctx, project) {
  return project.managerId === ctx.userId;
}

/** Task where-clause limited to visible projects. */
export function taskScope(ctx, extra = {}) {
  return { orgId: ctx.orgId, project: projectScope(ctx), ...extra };
}

export async function getAccessibleTask(ctx, taskId, include) {
  const task = await prisma.task.findFirst({ where: taskScope(ctx, { id: taskId }), include });
  if (!task) throw new NotFoundError("Task not found.");
  return task;
}

/** Is `userId` an active member of the context organization? */
export async function assertMember(ctx, userId, { allowClient = false } = {}) {
  if (!userId) return null;
  const m = await prisma.membership.findUnique({ where: { orgId_userId: { orgId: ctx.orgId, userId } }, include: { role: true } });
  if (!m || m.status !== "ACTIVE" || (!allowClient && m.role.isClient)) throw new ForbiddenError("User is not an active member of this organization.");
  return m;
}
