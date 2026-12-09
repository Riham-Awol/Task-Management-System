import { prisma } from "@/lib/db";
import { routeContext, errorResponse } from "@/lib/route-auth";
import { hasPerm, projectScope } from "@/lib/context";
import { invoiceToPDF } from "@/lib/export";
import { deriveInvoiceStatus } from "@/lib/calc/finance";
import { INVOICE_STATUSES } from "@/lib/constants";
import { D } from "@/lib/calc/money";

export async function GET(req, { params }) {
  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const { ctx, error } = await routeContext(searchParams.get("org"), { allowClient: true });
  if (error) return error;
  try {
    const where = { id, orgId: ctx.orgId };
    if (ctx.isClient) {
      // Clients only get issued invoices of their own client account
      Object.assign(where, { clientId: ctx.clientId || "__none__", status: { not: "DRAFT" } });
    } else if (!hasPerm(ctx, "finance.view")) {
      return new Response("Not found", { status: 404 });
    }
    const invoice = await prisma.invoice.findFirst({ where, include: { items: { orderBy: { order: "asc" } }, client: true, project: true, payments: { where: { status: "CONFIRMED" } } } });
    if (!invoice) return new Response("Not found", { status: 404 });
    if (ctx.isClient && invoice.projectId && !(await prisma.project.findFirst({ where: projectScope(ctx, { id: invoice.projectId }) }))) return new Response("Not found", { status: 404 });
    const paid = invoice.payments.reduce((s, p) => s.plus(D(p.amount)), D(0));
    invoice.displayStatus = INVOICE_STATUSES[deriveInvoiceStatus({ status: invoice.status, total: invoice.total, paid, dueDate: invoice.dueDate })];
    const pdf = await invoiceToPDF({ invoice, org: ctx.org, client: invoice.client, project: invoice.project, paid: paid.toNumber() });
    return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${searchParams.get("inline") ? "inline" : "attachment"}; filename="${invoice.number}.pdf"` } });
  } catch (e) {
    return errorResponse(e);
  }
}
