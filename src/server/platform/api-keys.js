import { prisma } from "@/lib/db";
import { AppError, NotFoundError } from "@/lib/errors";
import { requirePerm, loadOrgContext } from "@/lib/context";
import { writeAudit } from "@/lib/audit";
import { randomToken, sha256 } from "@/lib/auth/crypto";

export const API_SCOPES = { "read": "Read cost data and reports through the REST API (GET only)" };

export async function listApiKeys(ctx) {
  requirePerm(ctx, "integration.manage");
  return prisma.apiKey.findMany({ where: { orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, prefix: true, scopes: true, createdById: true, lastUsedAt: true, expiresAt: true, revokedAt: true, createdAt: true } });
}

/** The full key is returned once. Only its SHA-256 hash is stored. */
export async function createApiKey(ctx, { name, expiresInDays }) {
  requirePerm(ctx, "integration.manage");
  const active = await prisma.apiKey.count({ where: { orgId: ctx.orgId, revokedAt: null } });
  if (active >= 25) throw new AppError("Revoke unused keys first (limit 25 active keys).");
  const key = `ciq_${randomToken(30)}`;
  const row = await prisma.apiKey.create({
    data: { orgId: ctx.orgId, name, prefix: key.slice(0, 12), keyHash: sha256(key), scopes: ["read"], createdById: ctx.userId, expiresAt: expiresInDays ? new Date(Date.now() + expiresInDays * 86400000) : null },
  });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "apikey.create", entityType: "ApiKey", entityId: row.id, summary: `Created API key ${name} (${row.prefix}…)` });
  return { id: row.id, key };
}

export async function revokeApiKey(ctx, { id }) {
  requirePerm(ctx, "integration.manage");
  const k = await prisma.apiKey.findFirst({ where: { id, orgId: ctx.orgId } });
  if (!k) throw new NotFoundError("API key not found.");
  if (k.revokedAt) return;
  await prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
  await writeAudit(prisma, { orgId: ctx.orgId, actorId: ctx.userId, ip: ctx.ip, action: "apikey.revoke", entityType: "ApiKey", entityId: id, summary: `Revoked API key ${k.name} (${k.prefix}…)` });
}

/**
 * Resolve a bearer key to a read-only org context. The key acts with its
 * creator's current permissions and data scope: if the creator leaves or
 * loses access, the key stops working. Returns null when invalid.
 */
export async function contextFromApiKey(raw, orgSlug) {
  if (!raw || !String(raw).startsWith("ciq_")) return null;
  const k = await prisma.apiKey.findUnique({ where: { keyHash: sha256(String(raw)) }, include: { org: { select: { slug: true } } } });
  if (!k || k.revokedAt || (k.expiresAt && k.expiresAt < new Date())) return null;
  if (orgSlug && k.org.slug !== orgSlug) return null;
  const ctx = await loadOrgContext(k.createdById, k.orgId, { byId: true });
  if (!ctx || ctx.isClient || ctx.suspended) return null;
  if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60000) await prisma.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  ctx.apiKey = { id: k.id, scopes: k.scopes };
  return ctx;
}
