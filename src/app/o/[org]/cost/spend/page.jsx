import { Plus, Download } from "lucide-react";
import { pageCtx, str } from "@/lib/page";
import { listTransactions } from "@/server/cost/spend";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FilterBar } from "@/components/app/filters";
import { ConfirmAction } from "@/components/app/confirm";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { TransactionDialog } from "@/components/cost/forms";
import { deleteTransactionAction } from "@/server/actions/cost";
import { categoryOptions, CATEGORY_LABELS } from "@/lib/cost/labels";
import { money, fmtDate, serialize } from "@/lib/utils";

export default async function SpendPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const f = { from: str(sp.from), to: str(sp.to), category: str(sp.category), supplierId: str(sp.supplier), departmentId: str(sp.department), q: str(sp.q) };
  const [data, opts] = await Promise.all([listTransactions(ctx, f, { take: 100, skip: (page - 1) * 100 }), costFormOpts(ctx)]);
  const perms = costPerms(ctx);
  const c = ctx.org.baseCurrency;
  const qs = new URLSearchParams(Object.entries({ org: ctx.org.slug, ...f }).filter(([, v]) => v)).toString();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[
          { name: "q", label: "Search description", type: "search" },
          { name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" },
          { name: "category", label: "Category", options: categoryOptions },
          { name: "supplier", label: "Supplier", options: opts.suppliers },
          ...(perms.all ? [{ name: "department", label: "Department", options: opts.departments }] : []),
        ]} />
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm"><a href={`/api/export/cost-spend?format=xlsx&${qs}`}><Download /> Excel</a></Button>
          {perms.manage && <TransactionDialog orgSlug={ctx.org.slug} opts={opts} trigger={<Button size="sm"><Plus /> Record spend</Button>} />}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{data.count} transaction(s) · total <strong className="text-foreground">{money(data.total, c)}</strong></p>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Date</TH><TH>Description</TH><TH>Supplier</TH><TH>Department</TH><TH>Category</TH><TH className="text-right">Original</TH><TH className="text-right">{c}</TH><TH>Source</TH><TH /></TR></THead>
          <TBody>
            {data.rows.length === 0 && <TR><TD colSpan={9} className="py-8 text-center text-muted-foreground">No transactions match these filters.</TD></TR>}
            {data.rows.map((t) => (
              <TR key={t.id}>
                <TD className="whitespace-nowrap">{fmtDate(t.date)}</TD>
                <TD>{t.description}{t.isOneTime && <Badge className="ml-1">one-time</Badge>}{t.isDemo && <Badge tone="amber" className="ml-1">demo</Badge>}</TD>
                <TD>{t.supplier?.name || "—"}</TD>
                <TD>{t.department?.name || "—"}</TD>
                <TD>{CATEGORY_LABELS[t.category]}</TD>
                <TD className="text-right tabular-nums">{money(t.amount, t.currency)}</TD>
                <TD className="text-right tabular-nums">{money(t.baseAmount, c)}</TD>
                <TD><Badge tone={t.source === "IMPORT" ? "blue" : "slate"}>{t.source.toLowerCase()}</Badge></TD>
                <TD className="whitespace-nowrap text-right">
                  {perms.manage && t.source === "MANUAL" && <TransactionDialog orgSlug={ctx.org.slug} opts={opts} tx={serialize(t)} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
                  {perms.manage && <ConfirmAction trigger={<Button variant="ghost" size="sm">Remove</Button>} title="Remove transaction" description={`${t.description} — ${money(t.amount, t.currency)}. The record is kept for audit but excluded from all figures.`} reason="required" destructive action={deleteTransactionAction} orgSlug={ctx.org.slug} input={{ id: t.id }} reasonField="reason" success="Removed" />}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      {data.count > 100 && (
        <div className="flex justify-end gap-2 text-sm">
          {page > 1 && <a className="text-primary" href={`?${new URLSearchParams({ ...sp, page: String(page - 1) })}`}>← Previous</a>}
          {page * 100 < data.count && <a className="text-primary" href={`?${new URLSearchParams({ ...sp, page: String(page + 1) })}`}>Next →</a>}
        </div>
      )}
    </div>
  );
}
