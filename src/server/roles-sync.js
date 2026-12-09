import { DEFAULT_ROLES, ALL_PERMISSIONS, COST_PERMISSIONS } from "@/lib/permissions";

/**
 * Bring an existing organization's system roles up to date after a module adds
 * permissions or roles. Never removes permissions an administrator granted;
 * only adds missing default roles and the new module permissions of defaults.
 */
export async function syncSystemRoles(db, orgId) {
  const existing = await db.role.findMany({ where: { orgId } });
  const byKey = new Map(existing.map((r) => [r.key, r]));
  const changes = [];
  for (const def of DEFAULT_ROLES) {
    const r = byKey.get(def.key);
    if (!r) {
      await db.role.create({ data: { orgId, key: def.key, name: def.name, description: def.description, permissions: def.permissions, isSystem: true, isClient: !!def.isClient } });
      changes.push(`created ${def.key}`);
      continue;
    }
    if (!r.isSystem) continue;
    const target = ["OWNER", "ADMIN"].includes(def.key) ? ALL_PERMISSIONS : def.permissions.filter((p) => COST_PERMISSIONS.includes(p));
    const add = target.filter((p) => !r.permissions.includes(p));
    if (add.length) {
      await db.role.update({ where: { id: r.id }, data: { permissions: [...r.permissions, ...add] } });
      changes.push(`${def.key} +${add.length}`);
    }
  }
  return changes;
}
