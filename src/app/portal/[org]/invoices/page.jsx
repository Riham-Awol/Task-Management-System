import { Download } from "lucide-react";
import { portalCtx } from "@/lib/portal-context";
import { portalInvoices } from "@/server/portal";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { PageHeader, Stat } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { InvoiceBadge, PaymentBadge } from "@/components/app/badges";
import { PAYMENT_METHODS } from "@/lib/constants";
import { money, fmtDate } from "@/lib/utils";

export const metadata = { title: "Invoices & payments" };

export default async function PortalInvoices({ params }) {
  const ctx = await portalCtx(params);
  const { invoices, payments } = await portalInvoices(ctx);
  // Outstanding per currency (never summed across currencies)
  const outstanding = {};
  for (const i of invoices) if (!["CANCELLED", "PAID"].includes(i.derivedStatus)) outstanding[i.currency] = (outstanding[i.currency] || 0) + Number(i.balance);
  const overdue = invoices.filter((i) => i.derivedStatus === "OVERDUE").length;
  return (
    <div className="space-y-6">
      <PageHeader title="Invoices & payments" description="Invoices issued to your organization and payments we have received." />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Outstanding" value={Object.keys(outstanding).length ? Object.entries(outstanding).map(([c, v]) => money(v, c)).join(" · ") : "Nothing due"} />
        <Stat label="Overdue invoices" value={overdue} tone={overdue ? "red" : undefined} />
        <Stat label="Payments received" value={payments.filter((p) => p.status === "CONFIRMED").length} />
      </div>
      <Card>
        <CardHeader><CardTitle>Invoices</CardTitle></CardHeader>
        <CardContent className="p-0">
          {invoices.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No invoices yet.</p> : (
            <Table><THead><TR><TH>Invoice</TH><TH>Project</TH><TH>Issued</TH><TH>Due</TH><TH className="text-right">Total</TH><TH className="text-right">Paid</TH><TH className="text-right">Balance</TH><TH>Status</TH><TH /></TR></THead>
              <TBody>{invoices.map((i) => (
                <TR key={i.id}>
                  <TD className="font-medium">{i.number}</TD><TD className="text-sm">{i.project?.name || "—"}</TD>
                  <TD className="text-xs">{fmtDate(i.issueDate)}</TD><TD className="text-xs">{fmtDate(i.dueDate)}</TD>
                  <TD className="text-right tabular-nums">{money(i.total, i.currency)}</TD><TD className="text-right tabular-nums">{money(i.paid, i.currency)}</TD><TD className="text-right font-medium tabular-nums">{money(i.balance, i.currency)}</TD>
                  <TD><InvoiceBadge status={i.derivedStatus} /></TD>
                  <TD><a href={`/api/invoices/${i.id}/pdf?org=${ctx.org.slug}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline"><Download className="size-3.5" /> PDF</a></TD>
                </TR>
              ))}</TBody></Table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Payments received</CardTitle></CardHeader>
        <CardContent className="p-0">
          {payments.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No payments recorded yet.</p> : (
            <Table><THead><TR><TH>Date</TH><TH>Invoice</TH><TH>Project</TH><TH>Method</TH><TH>Reference</TH><TH className="text-right">Amount</TH><TH>Status</TH></TR></THead>
              <TBody>{payments.map((p) => (
                <TR key={p.id}><TD className="text-xs">{fmtDate(p.receivedAt)}</TD><TD className="text-sm">{p.invoice?.number || "—"}</TD><TD className="text-sm">{p.project?.name || "—"}</TD><TD className="text-sm">{PAYMENT_METHODS[p.method]}</TD><TD className="text-xs">{p.reference || "—"}</TD><TD className="text-right tabular-nums">{money(p.amount, p.currency)}</TD><TD><PaymentBadge status={p.status} /></TD></TR>
              ))}</TBody></Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
