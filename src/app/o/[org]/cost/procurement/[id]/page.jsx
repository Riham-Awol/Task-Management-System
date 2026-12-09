import { notFound } from "next/navigation";
import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { getPurchaseOrder } from "@/server/cost/procurement";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { PO_STATUS, SINV_STATUS } from "@/lib/cost/labels";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ActionButton, ConfirmAction } from "@/components/app/confirm";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { PurchaseOrderForm, ReceiptDialog, Decision } from "@/components/cost/forms";
import { submitPurchaseOrderAction, decidePurchaseOrderAction, closePurchaseOrderAction } from "@/server/actions/cost";
import { money, fmtDate, serialize } from "@/lib/utils";
import { D } from "@/lib/calc/money";
import { NotFoundError } from "@/lib/errors";

export default async function PoPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  const sp = await searchParams;
  let po;
  try { po = await getPurchaseOrder(ctx, id); } catch (e) { if (e instanceof NotFoundError) notFound(); throw e; }
  const perms = costPerms(ctx);
  const items = po.items.map((i) => {
    const received = i.receiptItems.reduce((s, r) => s.plus(D(r.quantityReceived)), D(0));
    const invoiced = i.invoiceItems.filter((x) => x.invoice.status !== "REJECTED").reduce((s, r) => s.plus(D(r.quantity)), D(0));
    return { ...i, received: received.toNumber(), invoiced: invoiced.toNumber(), remaining: D(i.quantity).minus(received).toNumber(), quantity: Number(i.quantity) };
  });
  if (sp.edit === "1" && perms.procure && ["DRAFT", "REJECTED"].includes(po.status)) {
    const opts = await costFormOpts(ctx);
    return <div className="space-y-4"><h2 className="text-lg font-semibold">Edit {po.number}</h2><PurchaseOrderForm orgSlug={ctx.org.slug} opts={opts} po={serialize(po)} /></div>;
  }
  const own = po.createdById === ctx.userId;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/o/${ctx.org.slug}/cost/procurement`} className="text-sm text-muted-foreground hover:underline">← Purchase orders</Link>
          <h2 className="mt-1 text-lg font-semibold">{po.number} · {po.supplier.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><Badge tone={PO_STATUS[po.status][1]}>{PO_STATUS[po.status][0]}</Badge><span className="text-muted-foreground">{fmtDate(po.orderDate)} · {po.department?.name || "no department"} · {money(po.total, po.currency)}</span></div>
          {po.decisionNote && <p className="mt-1 text-sm">Decision note: {po.decisionNote}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {perms.procure && ["DRAFT", "REJECTED"].includes(po.status) && <Button asChild size="sm" variant="outline"><Link href="?edit=1">Edit</Link></Button>}
          {perms.procure && po.status === "DRAFT" && <ActionButton size="sm" action={submitPurchaseOrderAction} orgSlug={ctx.org.slug} input={po.id} success="Submitted for approval">Submit for approval</ActionButton>}
          {perms.approveProc && po.status === "PENDING_APPROVAL" && !own && <>
            <Decision orgSlug={ctx.org.slug} action={decidePurchaseOrderAction} id={po.id} decision="APPROVED" label="Approve purchase order" description={`${po.number} — ${money(po.total, po.currency)}`} trigger={<Button size="sm">Approve</Button>} success="Approved" />
            <Decision orgSlug={ctx.org.slug} action={decidePurchaseOrderAction} id={po.id} decision="REJECTED" label="Reject purchase order" required trigger={<Button size="sm" variant="outline">Reject</Button>} success="Rejected" />
          </>}
          {po.status === "PENDING_APPROVAL" && own && <span className="text-sm text-muted-foreground">Waiting for another approver</span>}
          {perms.procure && ["APPROVED", "RECEIVED"].includes(po.status) && items.some((i) => i.remaining > 0) && <ReceiptDialog orgSlug={ctx.org.slug} po={{ id: po.id, items: items.map((i) => ({ id: i.id, description: i.description, quantity: i.quantity, remaining: i.remaining })) }} trigger={<Button size="sm">Record receipt</Button>} />}
          {perms.procure && ["APPROVED", "RECEIVED"].includes(po.status) && <Button asChild size="sm" variant="outline"><Link href={`/o/${ctx.org.slug}/cost/invoices/new?po=${po.id}`}>Record supplier invoice</Link></Button>}
          {perms.procure && !["CLOSED", "DRAFT"].includes(po.status) && <ConfirmAction trigger={<Button size="sm" variant="ghost">Close</Button>} title="Close purchase order" reason="optional" action={closePurchaseOrderAction} orgSlug={ctx.org.slug} input={{ id: po.id }} reasonField="reason" success="Closed" />}
        </div>
      </div>
      <Card>
        <CardHeader><CardTitle>Items</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Item</TH><TH className="text-right">Ordered</TH><TH className="text-right">Unit price</TH><TH className="text-right">Received</TH><TH className="text-right">Invoiced</TH><TH className="text-right">Line total</TH></TR></THead>
            <TBody>{items.map((i) => <TR key={i.id}><TD>{i.description}</TD><TD className="text-right">{i.quantity}</TD><TD className="text-right tabular-nums">{money(i.unitPrice, po.currency)}</TD><TD className="text-right">{i.received}</TD><TD className={`text-right ${i.invoiced > i.received ? "text-red-600" : ""}`}>{i.invoiced}</TD><TD className="text-right tabular-nums">{money(i.lineTotal, po.currency)}</TD></TR>)}</TBody>
          </Table>
        </CardContent>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Receipts</CardTitle></CardHeader><CardContent>{po.receipts.length === 0 ? <p className="text-sm text-muted-foreground">Nothing received yet.</p> : <ul className="space-y-1 text-sm">{po.receipts.map((r) => <li key={r.id}>{fmtDate(r.receivedAt)} — {r.items.length} line(s){r.note ? ` · ${r.note}` : ""}</li>)}</ul>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Supplier invoices</CardTitle></CardHeader><CardContent>{po.invoices.length === 0 ? <p className="text-sm text-muted-foreground">No invoices yet.</p> : <ul className="space-y-1 text-sm">{po.invoices.map((i) => <li key={i.id} className="flex justify-between"><Link className="hover:underline" href={`/o/${ctx.org.slug}/cost/invoices/${i.id}`}>{i.invoiceNumber} · {fmtDate(i.invoiceDate)}</Link><Badge tone={SINV_STATUS[i.status][1]}>{SINV_STATUS[i.status][0]}</Badge></li>)}</ul>}</CardContent></Card>
      </div>
    </div>
  );
}
