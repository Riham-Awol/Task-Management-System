import crypto from "node:crypto";

/**
 * Append an entry to the organization's hash-chained audit trail.
 * Must be called with a Prisma client or transaction client. A per-organization
 * advisory lock serializes writers so `seq` and the chain stay consistent.
 * The database rejects UPDATE/DELETE on AuditLog (see migrations).
 */
export async function writeAudit(db, { orgId, actorId = null, action, entityType, entityId = null, projectId = null, summary, before = null, after = null, ip = null }) {
  const run = async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"audit:" + orgId}))`;
    const last = await tx.auditLog.findFirst({ where: { orgId }, orderBy: { seq: "desc" }, select: { seq: true, hash: true } });
    const seq = (last?.seq || 0) + 1;
    const prevHash = last?.hash || "GENESIS";
    const createdAt = new Date();
    const payload = { orgId, seq, actorId, action, entityType, entityId, projectId, summary, before: sanitize(before), after: sanitize(after), createdAt: createdAt.toISOString() };
    const hash = hashEntry(prevHash, payload);
    const row = await tx.auditLog.create({ data: { ...payload, createdAt, ip, prevHash, hash } });
    if (projectId) await tx.project.updateMany({ where: { id: projectId, orgId }, data: { lastActivityAt: createdAt } });
    return row;
  };
  // Inside an interactive transaction already? ($transaction is absent on tx clients)
  if (typeof db.$transaction !== "function") return run(db);
  return db.$transaction(run);
}

export function hashEntry(prevHash, p) {
  const canonical = stableStringify([prevHash, p.orgId, p.seq, p.actorId, p.action, p.entityType, p.entityId, p.projectId ?? null, p.summary, p.before ?? null, p.after ?? null, p.createdAt]);
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

/** Verify the chain for an organization. Returns { valid, checked, brokenAt }. */
export async function verifyAuditChain(db, orgId) {
  const rows = await db.auditLog.findMany({ where: { orgId }, orderBy: { seq: "asc" } });
  let prev = "GENESIS";
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.seq !== i + 1 || r.prevHash !== prev) return { valid: false, checked: i, brokenAt: r.seq };
    const expected = hashEntry(prev, { ...r, createdAt: r.createdAt.toISOString() });
    if (expected !== r.hash) return { valid: false, checked: i, brokenAt: r.seq };
    prev = r.hash;
  }
  return { valid: true, checked: rows.length, brokenAt: null };
}

/** Make values JSON-safe (Decimal/Date → string) and drop secrets. */
export function sanitize(obj) {
  if (obj === null || obj === undefined) return null;
  return JSON.parse(
    JSON.stringify(obj, (k, v) => {
      if (["passwordHash", "tokenHash"].includes(k)) return undefined;
      return v;
    }),
  );
}

/** Shallow diff helper for before/after records. */
export function diff(before, after, keys) {
  const b = {}, a = {};
  for (const k of keys) {
    const bv = before?.[k] ?? null;
    const av = after?.[k] ?? null;
    if (JSON.stringify(bv) !== JSON.stringify(av)) { b[k] = bv; a[k] = av; }
  }
  return Object.keys(a).length ? { before: b, after: a } : null;
}

/** Deterministic JSON (sorted object keys) — jsonb does not preserve key order. */
export function stableStringify(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
}
