import Link from "next/link";
import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { listSupplierInvoices } from "@/server/cost/procurement";
import { costPerms } from "@/lib/cost-page";
import { SINV_STATUS } from "@/lib/cost/labels";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FilterBar } from "@/components/app/filters";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { money, fmtDate } from "@/lib/utils";

export default async function InvoicesPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const status = SINV_STATUS[sp.status] ? sp.status : undefined;
  const rows = await listSupplierInvoices(ctx, { status });
  const perms = costPerms(ctx);
  const b = `/o/${ctx.org.slug}/cost/invoices`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(SINV_STATUS).map(([value, [label]]) => ({ value, label })) }]} />
        {perms.procure && <Button asChild size="sm"><Link href={`${b}/new`}><Plus /> Record supplier invoice</Link></Button>}
      </div>
      <p className="text-sm text-muted-foreground">Every invoice is checked against its purchase order and goods receipts (three-way match) and for arithmetic and tax errors. Issues are flagged for review; nothing is labelled fraud.</p>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Invoice</TH><TH>Supplier</TH><TH>PO</TH><TH>Date</TH><TH className="text-right">Total</TH><TH>Match</TH></TR></THead>
          <TBody>
            {rows.length === 0 && <TR><TD colSpan={6} className="py-8 text-center text-muted-foreground">No supplier invoices.</TD></TR>}
            {rows.map((i) => (
              <TR key={i.id}>
                <TD><Link className="font-medium hover:underline" href={`${b}/${i.id}`}>{i.invoiceNumber}</Link></TD>
                <TD>{i.supplier.name}</TD>
                <TD>{i.purchaseOrder?.number || <span className="text-muted-foreground">none</span>}</TD>
                <TD className="whitespace-nowrap">{fmtDate(i.invoiceDate)}</TD>
                <TD className="text-right tabular-nums">{money(i.total, i.currency)}</TD>
                <TD><Badge tone={SINV_STATUS[i.status][1]}>{SINV_STATUS[i.status][0]}</Badge>{i.matchResult?.issues?.length ? <span className="ml-1 text-xs text-muted-foreground">{i.matchResult.issues.length} issue(s)</span> : null}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
