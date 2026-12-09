import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { getRates } from "@/server/org";
import { Forbidden } from "@/components/app/forbidden";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { RateForm } from "./rate-form";
import { fmtDate, fmtDateTime } from "@/lib/utils";

export default async function RatesPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view")) return <Forbidden />;
  const [current, history] = await Promise.all([getRates(ctx.orgId), prisma.exchangeRate.findMany({ where: { orgId: ctx.orgId }, orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }], take: 200 })]);
  const users = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: [...new Set(history.map((h) => h.createdById))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const b = ctx.org.baseCurrency;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Current rates → {b}</CardTitle></CardHeader>
          <CardContent>
            {Object.keys(current).length === 0 ? <p className="text-sm text-muted-foreground">No rates yet. Only {b} amounts can be consolidated.</p> : (
              <ul className="space-y-1.5 text-sm">{Object.entries(current).map(([cur, r]) => <li key={cur} className="flex justify-between"><span>1 {cur}</span><span className="tabular-nums font-medium">{Number(r).toLocaleString("en-US", { maximumFractionDigits: 8 })} {b}</span></li>)}</ul>
            )}
          </CardContent>
        </Card>
        {hasPerm(ctx, "finance.manage") && (
          <Card>
            <CardHeader><CardTitle>Add a rate</CardTitle></CardHeader>
            <CardContent><RateForm orgSlug={ctx.org.slug} base={b} /><p className="mt-3 text-xs text-muted-foreground">Rates are never overwritten. Each conversion uses the latest rate effective on or before the reporting date; original transaction amounts are always kept.</p></CardContent>
          </Card>
        )}
      </div>
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>Rate history</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Currency</TH><TH className="text-right">Rate to {b}</TH><TH>Effective</TH><TH>Entered by</TH></TR></THead>
            <TBody>{history.map((h) => <TR key={h.id}><TD>{h.currency}</TD><TD className="text-right tabular-nums">{String(h.rateToBase)}</TD><TD>{fmtDate(h.effectiveDate)}</TD><TD className="text-xs text-muted-foreground">{users[h.createdById]} · {fmtDateTime(h.createdAt)}</TD></TR>)}</TBody>
          </Table>
          {history.length === 0 && <p className="px-5 py-6 text-center text-sm text-muted-foreground">No rate history.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
