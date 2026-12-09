import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { costOverview } from "@/server/cost/dashboard";
import { Stat, Alert, EmptyState } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { ColumnChart, BarList } from "@/components/charts/charts";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { FINDING_TYPES } from "@/lib/cost/detection";
import { money } from "@/lib/utils";
import { PiggyBank } from "lucide-react";

export default async function CostDashboard({ params }) {
  const ctx = await pageCtx(params);
  const o = await costOverview(ctx);
  const c = o.currency;
  const b = `/o/${ctx.org.slug}/cost`;
  const m = (v) => money(v, c, Math.abs(v) >= 100000);
  if (!o.hasData && !o.findings.open && !o.savings.counts.identified) {
    return <EmptyState icon={PiggyBank} title="No cost data yet" description="Import bank or accounting exports, add subscriptions, or record purchase orders. Every figure here is calculated from your records." action={ctx.perms.has("cost.manage") ? <Link className="text-sm font-medium text-primary" href={`${b}/imports`}>Import data →</Link> : null} />;
  }
  return (
    <div className="space-y-6">
      {o.missingRates.length > 0 && <Alert title="Missing exchange rates">Amounts in {o.missingRates.join(", ")} are excluded from consolidated totals until a rate is added under Finance → Exchange rates.</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={`Spend, last ${o.period.months} months`} value={m(o.totalSpend)} />
        <Stat label={`Last full month (${o.lastFullMonth.month})`} value={m(o.lastFullMonth.value)} hint={o.monthChangePct === null ? `Month to date: ${m(o.thisMonth)}` : `${o.monthChangePct > 0 ? "+" : ""}${o.monthChangePct}% vs the month before · MTD ${m(o.thisMonth)}`} tone={o.monthChangePct > 10 ? "amber" : undefined} />
        <Stat label="Open leakage findings" value={o.findings.open} hint={`${o.findings.high} high confidence`} tone={o.findings.high ? "red" : undefined} href={`${b}/leakage`} />
        <Stat label="Potential impact (estimate / yr)" value={m(o.findings.estimatedAnnualImpact)} hint="Leads for review, not savings" href={`${b}/leakage`} />
        <Stat label="Verified net savings" value={m(o.savings.verified.net)} hint={`${o.savings.verified.count} independent verification(s)`} tone={o.savings.verified.net > 0 ? "green" : undefined} href={`${b}/verification`} />
        <Stat label="Invoices needing review" value={o.invoicesNeedingReview} tone={o.invoicesNeedingReview ? "red" : undefined} href={`${b}/invoices?status=DISCREPANCY`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Monthly spend ({c})</CardTitle></CardHeader>
          <CardContent><ColumnChart data={o.monthlySpend} x="month" money series={[{ key: "value", name: "Spend" }]} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Savings pipeline</CardTitle><CardDescription>Estimates and verified savings are kept apart.</CardDescription></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {[["Identified", o.savings.estimated.identified, o.savings.counts.identified], ["Approved", o.savings.estimated.approved, o.savings.counts.approved], ["Implemented", o.savings.estimated.implemented, o.savings.counts.implemented]].map(([l, v, n]) => (
              <div key={l} className="flex items-center justify-between"><span>{l} <span className="text-muted-foreground">({n})</span> <Badge>estimate</Badge></span><span className="tabular-nums">{money(v, c)}/yr</span></div>
            ))}
            <div className="border-t pt-3">
              <div className="flex items-center justify-between font-medium"><span>Verified net savings <Badge tone="green">actual</Badge></span><span className="tabular-nums text-emerald-700">{money(o.savings.verified.net, c)}</span></div>
              <div className="mt-1 flex items-center justify-between text-muted-foreground"><span>Annualized recurring (if sustained)</span><span className="tabular-nums">{money(o.savings.verified.annualizedRecurring, c)}</span></div>
              <div className="mt-1 flex items-center justify-between text-muted-foreground"><span>Implementation costs deducted</span><span className="tabular-nums">{money(o.savings.verified.implementationCost, c)}</span></div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card><CardHeader><CardTitle>Spend by category</CardTitle></CardHeader><CardContent><BarList data={o.byCategory.slice(0, 8).map((x) => ({ ...x, name: CATEGORY_LABELS[x.name] || x.name }))} label="name" value="value" money name="Spend" /></CardContent></Card>
        <Card><CardHeader><CardTitle>Spend by department</CardTitle></CardHeader><CardContent><BarList data={o.byDepartment.slice(0, 8)} label="name" value="value" money name="Spend" /></CardContent></Card>
        <Card><CardHeader><CardTitle>Top suppliers</CardTitle></CardHeader><CardContent><BarList data={o.topSuppliers.slice(0, 8)} label="name" value="value" money name="Spend" /></CardContent></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Leakage by type</CardTitle><CardDescription>{o.findings.crossDepartment} finding(s) span more than two departments.</CardDescription></CardHeader>
          <CardContent>
            {o.findings.byType.length === 0 ? <p className="text-sm text-muted-foreground">No open findings.</p> : (
              <ul className="divide-y text-sm">
                {o.findings.byType.map((f) => (
                  <li key={f.type} className="flex items-center justify-between py-2"><Link className="hover:underline" href={`${b}/leakage?type=${f.type}`}>{FINDING_TYPES[f.type] || f.type} <span className="text-muted-foreground">({f.count})</span></Link><span className="tabular-nums">{f.impact ? `${money(f.impact, c)}/yr` : "—"}</span></li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Budgets</CardTitle><CardDescription>{o.budgets.over} over budget · {o.budgets.atRisk} above 85%</CardDescription></CardHeader>
          <CardContent>
            {o.budgets.rows.length === 0 ? <p className="text-sm text-muted-foreground">No budgets defined. <Link className="text-primary" href={`${b}/budgets`}>Create one</Link></p> : (
              <ul className="space-y-3 text-sm">
                {o.budgets.rows.map((x) => (
                  <li key={x.id}>
                    <div className="flex justify-between"><span>{x.name}</span><span className="tabular-nums">{money(x.spent, c)} / {money(x.amount, c)}</span></div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full" style={{ width: `${Math.min(100, x.utilizationPct || 0)}%`, background: x.utilizationPct > 100 ? "#b42318" : x.utilizationPct > 85 ? "#b54708" : "#14243A" }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>SaaS</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
          <div><div className="text-muted-foreground">Active subscriptions</div><div className="text-lg font-semibold">{o.saas.activeCount}</div></div>
          <div><div className="text-muted-foreground">Monthly cost</div><div className="text-lg font-semibold">{money(o.saas.monthly, c)}</div></div>
          <div><div className="text-muted-foreground">Seats assigned</div><div className="text-lg font-semibold">{o.saas.assigned} / {o.saas.seats}</div></div>
          <div><div className="text-muted-foreground">Renewing in 30 days</div><div className="text-lg font-semibold">{o.saas.renewing30}</div></div>
          <div><div className="text-muted-foreground">Licenses with usage data</div><div className="text-lg font-semibold">{o.saas.activityKnown}</div>{o.saas.activityKnown === 0 && <div className="text-xs text-muted-foreground">Import usage to detect inactive licenses</div>}</div>
        </CardContent>
      </Card>
    </div>
  );
}
