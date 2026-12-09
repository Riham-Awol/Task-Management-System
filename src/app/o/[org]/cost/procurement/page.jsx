import Link from "next/link";
import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { listPurchaseOrders } from "@/server/cost/procurement";
import { costPerms } from "@/lib/cost-page";
import { PO_STATUS } from "@/lib/cost/labels";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FilterBar } from "@/components/app/filters";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { money, fmtDate } from "@/lib/utils";

export default async function ProcurementPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const status = PO_STATUS[sp.status] ? sp.status : undefined;
  const rows = await listPurchaseOrders(ctx, { status });
  const perms = costPerms(ctx);
  const b = `/o/${ctx.org.slug}/cost/procurement`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(PO_STATUS).map(([value, [label]]) => ({ value, label })) }]} />
        {perms.procure && <Button asChild size="sm"><Link href={`${b}/new`}><Plus /> New purchase order</Link></Button>}
      </div>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>PO</TH><TH>Supplier</TH><TH>Department</TH><TH>Date</TH><TH className="text-right">Total</TH><TH>Receipts</TH><TH>Invoices</TH><TH>Status</TH></TR></THead>
          <TBody>
            {rows.length === 0 && <TR><TD colSpan={8} className="py-8 text-center text-muted-foreground">No purchase orders.</TD></TR>}
            {rows.map((p) => (
              <TR key={p.id}>
                <TD><Link className="font-medium hover:underline" href={`${b}/${p.id}`}>{p.number}</Link></TD>
                <TD>{p.supplier.name}</TD>
                <TD>{p.department?.name || "—"}</TD>
                <TD className="whitespace-nowrap">{fmtDate(p.orderDate)}</TD>
                <TD className="text-right tabular-nums">{money(p.total, p.currency)}</TD>
                <TD>{p._count.receipts}</TD>
                <TD>{p._count.invoices}</TD>
                <TD><Badge tone={PO_STATUS[p.status][1]}>{PO_STATUS[p.status][0]}</Badge></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
