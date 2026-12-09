import { notFound } from "next/navigation";
import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { costScope } from "@/server/cost/common";
import { costPerms } from "@/lib/cost-page";
import { SINV_STATUS, ISSUE_LABELS } from "@/lib/cost/labels";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ActionButton } from "@/components/app/confirm";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Decision, PaidDialog } from "@/components/cost/forms";
import { decideSupplierInvoiceAction, rematchInvoiceAction } from "@/server/actions/cost";
import { money, fmtDate } from "@/lib/utils";

export default async function InvoicePage({ params }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  const inv = await prisma.supplierInvoice.findFirst({ where: costScope(ctx, { id }), include: { supplier: true, purchaseOrder: true, department: true, items: { orderBy: { order: "asc" }, include: { purchaseOrderItem: true } } } });
  if (!inv) notFound();
  const perms = costPerms(ctx);
  const open = ["RECEIVED", "MATCHED", "DISCREPANCY"].includes(inv.status);
  const issues = inv.matchResult?.issues || [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/o/${ctx.org.slug}/cost/invoices`} className="text-sm text-muted-foreground hover:underline">← Supplier invoices</Link>
          <h2 className="mt-1 text-lg font-semibold">{inv.invoiceNumber} · {inv.supplier.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><Badge tone={SINV_STATUS[inv.status][1]}>{SINV_STATUS[inv.status][0]}</Badge><span className="text-muted-foreground">{fmtDate(inv.invoiceDate)}{inv.dueDate ? ` · due ${fmtDate(inv.dueDate)}` : ""} · {inv.purchaseOrder ? <Link className="text-primary" href={`/o/${ctx.org.slug}/cost/procurement/${inv.purchaseOrderId}`}>{inv.purchaseOrder.number}</Link> : "no PO"}</span></div>
          {inv.reviewNote && <p className="mt-1 text-sm">Review note: {inv.reviewNote}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {perms.procure && open && <ActionButton size="sm" variant="outline" action={rematchInvoiceAction} orgSlug={ctx.org.slug} input={inv.id} success="Re-checked">Re-check match</ActionButton>}
          {perms.approveProc && open && inv.createdById !== ctx.userId && <>
            <Decision orgSlug={ctx.org.slug} action={decideSupplierInvoiceAction} id={inv.id} decision="APPROVED" label="Approve for payment" description={issues.length ? "This invoice has unresolved issues — explain why it is acceptable." : "Matches PO and receipts."} required={issues.length > 0} trigger={<Button size="sm">Approve</Button>} success="Approved" />
            <Decision orgSlug={ctx.org.slug} action={decideSupplierInvoiceAction} id={inv.id} decision="REJECTED" label="Reject invoice" required trigger={<Button size="sm" variant="outline">Reject</Button>} success="Rejected" />
          </>}
          {perms.manage && inv.status === "APPROVED" && <PaidDialog orgSlug={ctx.org.slug} invoice={{ id: inv.id, invoiceNumber: inv.invoiceNumber }} trigger={<Button size="sm">Mark paid</Button>} />}
        </div>
      </div>
      {issues.length > 0 ? (
        <Alert tone="red" title={`${issues.length} issue(s) need review${inv.matchResult.potentialOverbilling ? ` — up to ${money(inv.matchResult.potentialOverbilling, inv.currency)} may be overbilled` : ""}`}>
          <ul className="mt-1 list-disc pl-5">{issues.map((i, k) => <li key={k}><strong>{ISSUE_LABELS[i.code] || i.code}:</strong> {i.message}</li>)}</ul>
        </Alert>
      ) : inv.matchResult && <Alert tone="green">Prices, quantities, receipts and tax all match.</Alert>}
      <Card>
        <CardHeader><CardTitle>Lines</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Item</TH><TH>PO line</TH><TH className="text-right">Qty</TH><TH className="text-right">Unit price</TH><TH className="text-right">PO price</TH><TH className="text-right">Tax %</TH><TH className="text-right">Line total</TH></TR></THead>
            <TBody>{inv.items.map((l) => <TR key={l.id}><TD>{l.description}</TD><TD className="text-sm text-muted-foreground">{l.purchaseOrderItem?.description || "—"}</TD><TD className="text-right">{Number(l.quantity)}</TD><TD className="text-right tabular-nums">{money(l.unitPrice, inv.currency)}</TD><TD className="text-right tabular-nums text-muted-foreground">{l.purchaseOrderItem ? money(l.purchaseOrderItem.unitPrice, inv.currency) : "—"}</TD><TD className="text-right">{Number(l.taxPct)}</TD><TD className="text-right tabular-nums">{money(l.lineTotal, inv.currency)}</TD></TR>)}</TBody>
          </Table>
          <div className="space-y-1 border-t p-4 text-right text-sm"><div>Subtotal {money(inv.subtotal, inv.currency)}</div><div>Tax {money(inv.taxTotal, inv.currency)}</div><div className="font-semibold">Total {money(inv.total, inv.currency)}</div><div className="text-xs text-muted-foreground">Totals as printed by the supplier</div></div>
        </CardContent>
      </Card>
    </div>
  );
}
