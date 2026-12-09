import { prisma } from "@/lib/db";
import { AppError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { makeConverter, round2, D } from "@/lib/calc/money";
import { getRates } from "@/server/org";

/**
 * Cost data scope. `cost.view_all` sees the whole organization; `cost.view`
 * alone sees only the member's own department. Enforced on every query here,
 * never only in the UI.
 */
export function costScope(ctx, extra = {}) {
  requireCostView(ctx);
  const base = { orgId: ctx.orgId, ...extra };
  if (ctx.perms.has("cost.view_all")) return base;
  return { ...base, departmentId: ctx.membership.departmentId || "__none__" };
}

export function requireCostView(ctx) {
  if (ctx.isClient || !(ctx.perms.has("cost.view") || ctx.perms.has("cost.view_all"))) throw new ForbiddenError();
}

export const seesAll = (ctx) => ctx.perms.has("cost.view_all");

export function canSeeDepartment(ctx, departmentId) {
  return seesAll(ctx) || (!!departmentId && departmentId === ctx.membership.departmentId);
}

/**
 * Validate a department id for writes. Department-scoped users can only
 * create records for their own department.
 */
export async function resolveDepartment(ctx, departmentId) {
  if (!seesAll(ctx)) {
    if (!ctx.membership.departmentId) throw new ForbiddenError("You are not assigned to a department.");
    if (departmentId && departmentId !== ctx.membership.departmentId) throw new ForbiddenError("You can only record items for your own department.");
    return ctx.membership.departmentId;
  }
  if (!departmentId) return null;
  const d = await prisma.department.findFirst({ where: { id: departmentId, orgId: ctx.orgId }, select: { id: true } });
  if (!d) throw new NotFoundError("Department not found.");
  return d.id;
}

export async function assertInOrg(model, orgId, id, label) {
  if (!id) return null;
  const row = await prisma[model].findFirst({ where: { id, orgId }, select: { id: true } });
  if (!row) throw new NotFoundError(`${label} not found.`);
  return row.id;
}

/** Converter to the organization's base currency. Original values are kept; base values are added. */
export async function baseConverter(orgId, baseCurrency, asOf = new Date()) {
  const rates = await getRates(orgId, asOf);
  const conv = makeConverter(baseCurrency, rates);
  return {
    base: baseCurrency,
    rates,
    /** → { baseAmount, fxRate } or throws when no rate is configured (never guesses). */
    toBase(amount, currency) {
      if (currency === baseCurrency) return { baseAmount: round2(D(amount)).toFixed(2), fxRate: "1" };
      const v = conv.convert(amount, currency, baseCurrency);
      if (v === null) throw new AppError(`No exchange rate for ${currency} → ${baseCurrency}. Add one under Settings → Currencies first.`);
      return { baseAmount: round2(v).toFixed(2), fxRate: D(rates[currency]).toString() };
    },
    /** Lenient: returns null when not convertible (used for analytics, missing rates are reported). */
    tryBase(amount, currency) {
      const v = conv.convert(amount, currency, baseCurrency);
      return v === null ? null : v;
    },
    missing: conv.missing,
  };
}

/** Monthly cost of a subscription in its own currency. */
export function monthlyCost(sub) {
  return sub.billingCycle === "ANNUAL" ? D(sub.cost).div(12) : D(sub.cost);
}

export async function departmentNames(orgId) {
  const rows = await prisma.department.findMany({ where: { orgId }, select: { id: true, name: true } });
  return Object.fromEntries(rows.map((d) => [d.id, d.name]));
}

export async function userNames(orgId) {
  const rows = await prisma.membership.findMany({ where: { orgId }, select: { userId: true, user: { select: { name: true } } } });
  return Object.fromEntries(rows.map((m) => [m.userId, m.user.name]));
}
