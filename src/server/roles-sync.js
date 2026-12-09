import { DEFAULT_ROLES, ALL_PERMISSIONS, ADDED_PERMISSIONS, RETIRED_ROLE_KEYS } from "@/lib/permissions";

/**
 * Bring an existing organization's roles up to date after an upgrade.
 * - Creates missing default roles.
 * - Grants newly added permissions to the default roles that include them.
 * - Removes permission keys that no longer exist (e.g. the former CostIQ ones).
 * - Retired default roles: deleted when nobody holds them; otherwise kept as a
 *   custom role so an administrator can reassign those members.
 * Never removes a permission that still exists.
 */
export async function syncSystemRoles(db, orgId) {
  const existing = await db.role.findMany({ where: { orgId } });
  const byKey = new Map(existing.map((r) => [r.key, r]));
  const known = new Set(ALL_PERMISSIONS);
  const changes = [];
  for (const r of existing) {
    const stale = r.permissions.filter((p) => !known.has(p));
    if (RETIRED_ROLE_KEYS.includes(r.key) && r.isSystem) {
      const holders = await db.membership.count({ where: { roleId: r.id } }) + await db.invitation.count({ where: { roleId: r.id, acceptedAt: null } });
      if (!holders) {
        await db.role.delete({ where: { id: r.id } });
        changes.push(`deleted ${r.key}`);
        continue;
      }
      await db.role.update({ where: { id: r.id }, data: { isSystem: false, permissions: r.permissions.filter((p) => known.has(p)) } });
      changes.push(`${r.key} kept as custom role (${holders} member(s) or invitation(s))`);
      continue;
    }
    if (stale.length) {
      await db.role.update({ where: { id: r.id }, data: { permissions: r.permissions.filter((p) => known.has(p)) } });
      r.permissions = r.permissions.filter((p) => known.has(p));
      changes.push(`${r.key} -${stale.length}`);
    }
  }
  for (const def of DEFAULT_ROLES) {
    const r = byKey.get(def.key);
    if (!r) {
      await db.role.create({ data: { orgId, key: def.key, name: def.name, description: def.description, permissions: def.permissions, isSystem: true, isClient: !!def.isClient } });
      changes.push(`created ${def.key}`);
      continue;
    }
    if (!r.isSystem) continue;
    const target = ["OWNER", "ADMIN"].includes(def.key) ? ALL_PERMISSIONS : def.permissions.filter((p) => ADDED_PERMISSIONS.includes(p));
    const add = target.filter((p) => !r.permissions.includes(p));
    if (add.length) {
      await db.role.update({ where: { id: r.id }, data: { permissions: [...r.permissions, ...add] } });
      changes.push(`${def.key} +${add.length}`);
    }
  }
  return changes;
}
