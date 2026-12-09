import "server-only";
import { getOrgContext } from "@/lib/org-context";
import { prisma } from "@/lib/db";
import { projectScope } from "@/lib/context";

/** Resolve the org context for a page from its route params. */
export async function pageCtx(params, opts) {
  const { org } = await params;
  return getOrgContext(org, opts);
}

/** Parse YYYY-MM-DD search param into a UTC Date (end of day when `end`). */
export function dateParam(v, end = false) {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T${end ? "23:59:59.999" : "00:00:00.000"}Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export const str = (v) => (typeof v === "string" && v.length < 200 ? v : undefined);

/** Projects the member can see, for filter dropdowns. */
export async function projectOptions(ctx, { includeArchived = false } = {}) {
  const ps = await prisma.project.findMany({ where: projectScope(ctx, includeArchived ? {} : { archivedAt: null }), select: { id: true, name: true, code: true }, orderBy: { name: "asc" } });
  return ps.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }));
}

export async function memberOptions(ctx, { staffOnly = true } = {}) {
  const ms = await prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", ...(staffOnly ? { role: { isClient: false } } : {}) }, include: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } });
  return ms.map((m) => ({ value: m.userId, label: m.user.name }));
}

import { cache } from "react";
import { notFound } from "next/navigation";
import { getAccessibleProject } from "@/lib/context";

/** Project for a page (request-cached); 404 when not visible to ctx. */
export const loadProject = cache(async (ctx, id) => {
  try {
    return await getAccessibleProject(ctx, id, {
      client: true,
      manager: { select: { id: true, name: true, email: true, avatarColor: true } },
      members: { include: { user: { select: { id: true, name: true, email: true, avatarColor: true } } }, orderBy: { addedAt: "asc" } },
    });
  } catch {
    notFound();
  }
});
