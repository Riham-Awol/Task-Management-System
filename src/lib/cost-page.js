import "server-only";
import { prisma } from "@/lib/db";
import { seesAll } from "@/server/cost/common";

/** Dropdown options for CostIQ forms, limited to what the member may use. */
export async function costFormOpts(ctx) {
  const [departments, suppliers, branches, members, projects, rates] = await Promise.all([
    prisma.department.findMany({ where: { orgId: ctx.orgId, ...(seesAll(ctx) ? {} : { id: ctx.membership.departmentId || "__none__" }) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.supplier.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.branch.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false } }, include: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } }),
    prisma.project.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true } }),
    prisma.exchangeRate.findMany({ where: { orgId: ctx.orgId }, distinct: ["currency"], select: { currency: true } }),
  ]);
  const o = (rows) => rows.map((r) => ({ value: r.id, label: r.name }));
  return {
    departments: o(departments),
    suppliers: o(suppliers),
    branches: o(branches),
    members: members.map((m) => ({ value: m.userId, label: m.user.name })),
    projects: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })),
    currencies: [...new Set([ctx.org.baseCurrency, ...rates.map((r) => r.currency)])].map((c) => ({ value: c, label: c })),
    baseCurrency: ctx.org.baseCurrency,
  };
}

export function costPerms(ctx) {
  const p = (k) => ctx.perms.has(k);
  return { all: p("cost.view_all"), manage: p("cost.manage"), procure: p("procurement.manage"), approveProc: p("procurement.approve"), savings: p("savings.manage"), approveSavings: p("savings.approve"), verify: p("savings.verify") };
}

/** Measurable savings targets for the opportunity form. */
export async function targetOptions(ctx) {
  const [suppliers, subs] = await Promise.all([
    prisma.supplier.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.subscription.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { Supplier: suppliers.map((s) => ({ value: s.id, label: s.name })), Subscription: subs.map((s) => ({ value: s.id, label: s.name })) };
}
