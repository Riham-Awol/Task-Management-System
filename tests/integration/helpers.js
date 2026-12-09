import { prisma } from "@/lib/db";
import { registerUser, createOrganization } from "@/server/auth";
import { loadOrgContext } from "@/lib/context";

export { prisma };

export async function resetDb() {
  const tables = await prisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map((t) => `"${t.tablename}"`).join(", ");
  // TRUNCATE does not fire the row-level append-only triggers.
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`);
}

let n = 0;
export async function makeUser(name = "User") {
  n++;
  return registerUser({ name: `${name} ${n}`, email: `${name.toLowerCase().replace(/\s/g, "")}${n}-${Date.now()}@test.local`, password: "password123" });
}

/** Org with an owner; returns { org, owner, ownerCtx } */
export async function makeOrg(name = "Acme") {
  const owner = await makeUser("Owner");
  const org = await createOrganization(owner.id, { name, baseCurrency: "USD" });
  return { org, owner, ownerCtx: await ctxFor(owner.id, org.id) };
}

export async function ctxFor(userId, orgId) {
  const ctx = await loadOrgContext(userId, orgId, { byId: true });
  if (ctx) ctx.ip = "127.0.0.1";
  return ctx;
}

/** Add a member with a given system role key; returns { user, ctx } */
export async function addMember(org, roleKey, extra = {}) {
  const user = await makeUser(roleKey);
  const role = await prisma.role.findUnique({ where: { orgId_key: { orgId: org.id, key: roleKey } } });
  await prisma.membership.create({ data: { orgId: org.id, userId: user.id, roleId: role.id, ...extra } });
  return { user, ctx: await ctxFor(user.id, org.id) };
}

export function projectInput(over = {}) {
  return {
    name: "Website Revamp", type: "WEBSITE", status: "IN_PROGRESS", priority: "MEDIUM", currency: "USD",
    contractValue: "10000", budget: "4000", estimatedCost: "3000", memberIds: [], techStack: [], customFields: {},
    clientPortalEnabled: false, clientApprovalRequired: false, ...over,
  };
}

export function taskInput(projectId, over = {}) {
  return { projectId, title: "Build homepage", priority: "MEDIUM", labels: [], assigneeIds: [], customFields: {}, ...over };
}

export const day = (offset) => new Date(new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z").getTime() + offset * 86400000);
