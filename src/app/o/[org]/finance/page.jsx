import Link from "next/link";
import { redirect } from "next/navigation";
import { pageCtx, dateParam, str, projectOptions } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { orgFinancialOverview } from "@/server/finance";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Stat, Alert } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { FilterBar } from "@/components/app/filters";
import { ColumnChart, BarList } from "@/components/charts/charts";
import { money } from "@/lib/utils";

export default async function FinanceOverview({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view")) redirect(`/o/${ctx.org.slug}/finance/expenses`);
  const sp = await searchParams;
  const [ov, projects] = await Promise.all([orgFinancialOverview(ctx, { from: dateParam(sp.from), to: dateParam(sp.to, true), projectId: str(sp.project) }), projectOptions(ctx, { includeArchived: true })]);
  const b = ov.base;
  const t = ov.totals;
  const profit = ov.projects.reduce((s, p) => s + p.base.actualProfit, 0);
  const pct = (v) => (v === null || v === undefined ? "n/a" : `${v}%`);
  return (
    <div className="space-y-6">
      <FilterBar filters={[{ name: "project", label: "Project", options: projects }, { name: "from", label: "From", type: "date" }, { name: "to", label: "To", type: "date" }]} />
      {ov.missingRates.length > 0 && <Alert tone="amber" title="Missing exchange rates">No rate to {b} for {ov.missingRates.join(", ")}; those amounts are excluded from consolidated totals. <Link className="underline" href={`/o/${ctx.org.slug}/finance/rates`}>Add rates</Link>.</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total contract value" value={money(t.contractValue, b)} />
        <Stat label="Invoiced (period)" value={money(t.invoiced, b)} />
        <Stat label="Collected (period)" value={money(t.collected, b)} tone="green" />
        <Stat label="Outstanding receivables" value={money(t.outstanding, b)} hint={`${money(t.overdue, b)} overdue`} tone={t.overdue > 0 ? "red" : undefined} href={`/o/${ctx.org.slug}/finance/invoices?status=OVERDUE`} />
        <Stat label="Approved expenses (period)" value={money(t.expenses, b)} />
        <Stat label="Pending expenses" value={money(t.pendingExpenses, b)} hint="Not counted in cost until approved" href={`/o/${ctx.org.slug}/finance/expenses?status=PENDING`} />
        <Stat label="Net cash flow (period)" value={money(t.collected - t.expenses, b)} tone={t.collected - t.expenses < 0 ? "red" : "green"} />
        <Stat label="Actual profit (all time, projects)" value={money(profit, b)} tone={profit < 0 ? "red" : "green"} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Monthly collected vs approved expenses ({b})</CardTitle></CardHeader><CardContent><ColumnChart data={ov.monthly} x="month" money series={[{ key: "collected", name: "Collected" }, { key: "expenses", name: "Expenses" }]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Monthly invoiced ({b})</CardTitle></CardHeader><CardContent><ColumnChart data={ov.monthly} x="month" money series={[{ key: "invoiced", name: "Invoiced" }]} /></CardContent></Card>
        <Card><CardHeader><CardTitle>Expenses by category ({b})</CardTitle></CardHeader><CardContent><BarList data={ov.byCategory} label="name" value="value" money name="Expenses" /></CardContent></Card>
        <Card><CardHeader><CardTitle>Revenue by client — invoiced ({b})</CardTitle></CardHeader><CardContent><BarList data={ov.byClient} label="name" value="value" money name="Invoiced" /></CardContent></Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Project profitability</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Project</TH><TH>Client</TH><TH className="text-right">Contract</TH><TH className="text-right">Collected</TH><TH className="text-right">Outstanding</TH><TH className="text-right">Actual cost</TH><TH className="text-right">Actual profit</TH><TH className="text-right">Margin</TH><TH className="text-right">Budget used</TH></TR></THead>
            <TBody>
              {ov.projects.map((p) => (
                <TR key={p.id}>
                  <TD><Link className="font-medium hover:text-primary" href={`/o/${ctx.org.slug}/projects/${p.id}/finance`}>{p.name}</Link><div className="text-xs text-muted-foreground">{p.code} · {p.currency}</div></TD>
                  <TD className="text-sm">{p.client || "Internal"}</TD>
                  <TD className="text-right tabular-nums">{money(p.contractValue, p.currency)}</TD>
                  <TD className="text-right tabular-nums">{money(p.collected, p.currency)}</TD>
                  <TD className="text-right tabular-nums">{money(p.outstanding, p.currency)}</TD>
                  <TD className="text-right tabular-nums">{money(p.actualCost, p.currency)}</TD>
                  <TD className={`text-right font-medium tabular-nums ${p.actualProfit < 0 ? "text-red-600" : ""}`}>{money(p.actualProfit, p.currency)}</TD>
                  <TD className="text-right tabular-nums">{pct(p.profitMargin)}</TD>
                  <TD className={`text-right tabular-nums ${p.budgetUtilization > 100 ? "font-medium text-red-600" : ""}`}>{pct(p.budgetUtilization)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
