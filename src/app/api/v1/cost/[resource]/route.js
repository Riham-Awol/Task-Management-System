import { NextResponse } from "next/server";
import { routeContext, errorResponse } from "@/lib/route-auth";
import { NotFoundError } from "@/lib/errors";
import { costOverview } from "@/server/cost/dashboard";
import { listTransactions, listSubscriptions, budgetsWithSpend } from "@/server/cost/spend";
import { listFindings, listOpportunities, listVerifications } from "@/server/cost/savings";
import { listPurchaseOrders, listSupplierInvoices } from "@/server/cost/procurement";
import { importHistory } from "@/server/cost/imports";
import { requirePerm } from "@/lib/context";
import { requireCostView } from "@/server/cost/common";

/**
 * Read-only REST API for cost intelligence (session-authenticated, org-scoped).
 *   GET /api/v1/cost/{resource}?org=<slug>&...
 * Writes go through server actions so they share validation, CSRF protection and audit.
 */
const RESOURCES = {
  overview: (ctx) => costOverview(ctx),
  transactions: (ctx, q) => listTransactions(ctx, { from: q.get("from"), to: q.get("to"), category: q.get("category"), supplierId: q.get("supplierId"), departmentId: q.get("departmentId"), q: q.get("q") }, { take: Math.min(500, Number(q.get("limit")) || 100), skip: Math.max(0, Number(q.get("offset")) || 0) }),
  subscriptions: (ctx) => listSubscriptions(ctx),
  budgets: (ctx) => budgetsWithSpend(ctx),
  findings: (ctx, q) => listFindings(ctx, { status: q.get("status") || "OPEN", type: q.get("type") || undefined }),
  opportunities: (ctx, q) => listOpportunities(ctx, { status: q.get("status") || undefined }),
  verifications: (ctx, q) => listVerifications(ctx, { status: q.get("status") || undefined }),
  "purchase-orders": (ctx, q) => listPurchaseOrders(ctx, { status: q.get("status") || undefined }),
  "supplier-invoices": (ctx, q) => listSupplierInvoices(ctx, { status: q.get("status") || undefined }),
  imports: (ctx) => {
    requirePerm(ctx, "cost.manage");
    return importHistory(ctx);
  },
};

const STATUS_RE = /^[A-Z_]{2,30}$/;

export async function GET(req, { params }) {
  const { resource } = await params;
  const q = new URL(req.url).searchParams;
  const { ctx, error } = await routeContext(q.get("org"), { allowApiKey: true });
  if (error) return error;
  try {
    const fn = RESOURCES[resource];
    if (!fn) throw new NotFoundError("Unknown resource.");
    requireCostView(ctx);
    if (q.get("status") && !STATUS_RE.test(q.get("status"))) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    const data = await fn(ctx, q);
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
