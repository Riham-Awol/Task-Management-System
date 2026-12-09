import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown, Send, Pencil, Trash2, Ban, Plus, ChevronLeft } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { loadInvoices, loadPayments, financeFormOpts, invoiceFormOptions } from "@/lib/finance-page";
import { Forbidden } from "@/components/app/forbidden";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { InvoiceBadge } from "@/components/app/badges";
import { ConfirmAction } from "@/components/app/confirm";
import { PaymentDialog } from "@/components/finance/forms";
import { PaymentsTable } from "@/components/finance/tables";
import { InvoiceForm } from "@/components/finance/invoice-form";
import { sendInvoiceAction, cancelInvoiceAction, deleteInvoiceAction } from "@/server/actions/finance";
import { money, fmtDate, fmtDateTime, serialize } from "@/lib/utils";

export default async function InvoicePage({ params, searchParams }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view")) return <Forbidden />;
  const sp = await searchParams;
  const inv = await prisma.invoice.findFirst({ where: { id, orgId: ctx.orgId }, include: { items: { orderBy: { order: "asc" } }, client: true, project: { select: { id: true, name: true } }, milestone: { select: { title: true } } } });
  if (!inv) notFound();
  const [[row], payments, opts, creator] = await Promise.all([
    loadInvoices(ctx, { clientId: inv.clientId }).then((l) => l.filter((x) => x.id === inv.id)),
    loadPayments(ctx, {}).then((l) => l.filter((p) => p.invoiceId === inv.id)),
    financeFormOpts(ctx),
    prisma.user.findUnique({ where: { id: inv.createdById }, select: { name: true } }),
  ]);
  const manage = hasPerm(ctx, "finance.manage");
  const slug = ctx.org.slug;
  const c = inv.currency;
  if (sp.edit === "1" && inv.status === "DRAFT" && manage) {
    const fo = await invoiceFormOptions(ctx);
    return <Card><CardContent className="pt-6"><h2 className="mb-4 text-base font-semibold">Edit draft {inv.number}</h2><InvoiceForm orgSlug={slug} invoice={serialize(inv)} {...serialize(fo)} baseCurrency={ctx.org.baseCurrency} /></CardContent></Card>;
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/o/${slug}/finance/invoices`} className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ChevronLeft className="size-3" />Invoices</Link>
          <div className="flex items-center gap-3"><h2 className="text-lg font-semibold">{inv.number}</h2><InvoiceBadge status={row.derivedStatus} /></div>
          <p className="text-sm text-muted-foreground">{inv.client.name}{inv.project && <> · <Link className="hover:text-primary" href={`/o/${slug}/projects/${inv.project.id}/finance`}>{inv.project.name}</Link></>}{inv.milestone && <> · {inv.milestone.title}</>}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline"><a href={`/api/invoices/${inv.id}/pdf?org=${slug}`}><FileDown /> PDF</a></Button>
          {manage && inv.status === "DRAFT" && (
            <>
              <Button asChild size="sm" variant="outline"><Link href="?edit=1"><Pencil /> Edit</Link></Button>
              <ConfirmAction trigger={<Button size="sm"><Send /> Issue invoice</Button>} title={`Issue ${inv.number}?`} description="Issued invoices count as revenue and can no longer be edited. Client portal users are notified." action={sendInvoiceAction} orgSlug={slug} buildInput={() => inv.id} success="Invoice issued" />
              <ConfirmAction trigger={<Button size="sm" variant="ghost" className="text-red-600"><Trash2 /> Delete draft</Button>} title="Delete draft invoice?" destructive confirmLabel="Delete" action={deleteInvoiceAction} orgSlug={slug} buildInput={() => inv.id} success="Draft deleted" />
            </>
          )}
          {manage && ["SENT", "PARTIALLY_PAID"].includes(inv.status) && row.balance > 0 && <PaymentDialog orgSlug={slug} opts={opts.payment} defaults={{ invoiceId: inv.id, clientId: inv.clientId, projectId: inv.projectId || "", currency: c, amount: row.balance.toFixed(2) }} trigger={<Button size="sm"><Plus /> Record payment</Button>} />}
          {manage && ["SENT", "PARTIALLY_PAID"].includes(inv.status) && <ConfirmAction trigger={<Button size="sm" variant="ghost" className="text-red-600"><Ban /> Cancel</Button>} title="Cancel invoice?" description="Cancelled invoices stay on record and stop counting as revenue. Allocated payments must be refunded or cancelled first." reason="required" destructive action={cancelInvoiceAction} orgSlug={slug} buildInput={(r) => ({ id: inv.id, reason: r })} success="Invoice cancelled" />}
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="p-0">
            <Table>
              <THead><TR><TH>Description</TH><TH className="text-right">Qty</TH><TH className="text-right">Unit price</TH><TH className="text-right">Disc.</TH><TH className="text-right">Tax</TH><TH className="text-right">Amount</TH></TR></THead>
              <TBody>{inv.items.map((i) => <TR key={i.id}><TD>{i.description}</TD><TD className="text-right tabular-nums">{String(i.quantity)}</TD><TD className="text-right tabular-nums">{money(i.unitPrice, c)}</TD><TD className="text-right">{String(i.discountPct)}%</TD><TD className="text-right">{String(i.taxPct)}%</TD><TD className="text-right tabular-nums">{money(i.amount, c)}</TD></TR>)}</TBody>
            </Table>
            <dl className="ml-auto w-72 space-y-1 p-4 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular-nums">{money(inv.subtotal, c)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Discount</dt><dd className="tabular-nums">−{money(inv.discountTotal, c)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Tax</dt><dd className="tabular-nums">{money(inv.taxTotal, c)}</dd></div>
              <div className="flex justify-between border-t pt-1 font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(inv.total, c)}</dd></div>
              <div className="flex justify-between text-emerald-700"><dt>Paid</dt><dd className="tabular-nums">{money(row.paid, c)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Balance due</dt><dd className="tabular-nums">{money(row.balance, c)}</dd></div>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {[["Issue date", fmtDate(inv.issueDate)], ["Due date", fmtDate(inv.dueDate)], ["Currency", c], ["Created by", creator?.name], ["Created", fmtDateTime(inv.createdAt)], ["Issued", fmtDateTime(inv.sentAt)], ["Cancelled", inv.cancelledAt ? fmtDateTime(inv.cancelledAt) : "—"]].map(([k, v]) => <div key={k} className="flex justify-between gap-2"><span className="text-muted-foreground">{k}</span><span>{v}</span></div>)}
            {inv.notes && <div className="border-t pt-2"><div className="text-xs text-muted-foreground">Notes</div><p className="whitespace-pre-wrap">{inv.notes}</p></div>}
            {inv.terms && <div className="border-t pt-2"><div className="text-xs text-muted-foreground">Terms</div><p className="whitespace-pre-wrap">{inv.terms}</p></div>}
          </CardContent>
        </Card>
      </div>
      <Card><CardHeader><CardTitle>Payments allocated</CardTitle></CardHeader><CardContent className="p-0"><PaymentsTable payments={payments} orgSlug={slug} canManage={manage} /></CardContent></Card>
    </div>
  );
}
