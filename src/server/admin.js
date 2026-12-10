import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { writeAudit } from "@/lib/audit";

/**
 * Platform Super Admin operations. Super admins manage tenants and accounts
 * but do NOT get access to tenant business data unless they are members.
 */
function requireSuperAdmin(user) {
  if (!user?.isSuperAdmin) throw new ForbiddenError();
}

export async function platformStats(user) {
  requireSuperAdmin(user);
  const [orgs, users, projects, tasks, activeSessions] = await Promise.all([
    prisma.organization.count(),
    prisma.user.count(),
    prisma.project.count(),
    prisma.task.count(),
    prisma.session.count({ where: { expiresAt: { gt: new Date() } } }),
  ]);
  return { orgs, users, projects, tasks, activeSessions };
}

export async function listOrganizations(user) {
  requireSuperAdmin(user);
  return prisma.organization.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, slug: true, createdAt: true, suspendedAt: true, baseCurrency: true, primaryColor: true, _count: { select: { memberships: true, projects: true } } },
  });
}

export async function listUsers(user, q) {
  requireSuperAdmin(user);
  return prisma.user.findMany({
    where: q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, name: true, email: true, avatarColor: true, isSuperAdmin: true, disabledAt: true, emailVerifiedAt: true, lastLoginAt: true, createdAt: true, _count: { select: { memberships: true } } },
  });
}

export async function setOrgSuspended(user, orgId, suspended) {
  requireSuperAdmin(user);
  const org = await prisma.organization.findUnique({ where: { id: orgId } });
  if (!org) throw new NotFoundError();
  await prisma.organization.update({ where: { id: orgId }, data: { suspendedAt: suspended ? new Date() : null } });
  await writeAudit(prisma, { orgId, actorId: user.id, action: suspended ? "platform.org_suspend" : "platform.org_reactivate", entityType: "Organization", entityId: orgId, summary: `Platform admin ${suspended ? "suspended" : "reactivated"} the organization` });
}

export async function setUserDisabled(user, userId, disabled) {
  requireSuperAdmin(user);
  if (userId === user.id) throw new AppError("You cannot disable your own account.");
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { disabledAt: disabled ? new Date() : null } }),
    ...(disabled ? [prisma.session.deleteMany({ where: { userId } })] : []),
  ]);
}

export async function setSuperAdmin(user, userId, value) {
  requireSuperAdmin(user);
  if (userId === user.id && !value) throw new AppError("You cannot remove your own super admin role.");
  await prisma.user.update({ where: { id: userId }, data: { isSuperAdmin: value } });
}
