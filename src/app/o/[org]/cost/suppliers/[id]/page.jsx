import { notFound } from "next/navigation";
import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { supplierProfile } from "@/server/cost/spend";
import { costPerms } from "@/lib/cost-page";
import { PO_STATUS, SINV_STATUS, CATEGORY_LABELS } from "@/lib/cost/labels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Stat } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ConfirmAction } from "@/components/app/confirm";
import { SupplierDialog } from "@/components/cost/forms";
import { archiveSupplierAction } from "@/server/actions/cost";
import { money, fmtDate, serialize } from "@/lib/utils";
import { AppError } from "@/lib/errors";
import { Forbidden } from "@/components/app/forbidden";

export default async function SupplierPage({ params }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  let p;
  try { p = await supplierProfile(ctx, id); } catch (e) { if (e.code === "NOT_FOUND") notFound(); if (e instanceof AppError) return <Forbidden message={e.message} />; throw e; }
  const s = p.supplier;
  const perms = costPerms(ctx);
  const c = ctx.org.baseCurrency;
  const b = `/o/${ctx.org.slug}/cost`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`${b}/suppliers`} className="text-sm text-muted-foreground hover:underline">← Suppliers</Link>
          <h2 className="mt-1 text-lg font-semibold">{s.name}</h2>
          <p className="text-sm text-muted-foreground">{CATEGORY_LABELS[s.category]}{s.taxId ? ` · Tax ID ${s.taxId}` : ""}{s.email ? ` · ${s.email}` : ""}{s.phone ? ` · ${s.phone}` : ""}{s.paymentTerms ? ` · ${s.paymentTerms}` : ""}</p>
          {s.deletedAt && <Badge tone="slate">Archived</Badge>}
        </div>
        {perms.manage && !s.deletedAt && <div className="flex gap-2"><SupplierDialog orgSlug={ctx.org.slug} supplier={serialize(s)} trigger={<Button size="sm" variant="outline">Edit</Button>} /><ConfirmAction trigger={<Button size="sm" variant="ghost">Archive</Button>} title="Archive supplier" description="History is kept; the supplier is hidden from new forms." action={archiveSupplierAction} orgSlug={ctx.org.slug} input={s.id} success="Archived" /></div>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Spend, last 12 months" value={money(p.spend12, c)} />
        <Stat label="Purchase orders" value={p.purchaseOrders.length} />
        <Stat label="Invoices needing review" value={p.invoiceIssues} tone={p.invoiceIssues ? "red" : undefined} />
        <Stat label="Subscriptions" value={p.subscriptions.length} />
      </div>
      {s.notes && <p className="text-sm">{s.notes}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Purchase orders</CardTitle></CardHeader><CardContent><ul className="space-y-1 text-sm">{p.purchaseOrders.length === 0 && <li className="text-muted-foreground">None.</li>}{p.purchaseOrders.map((o) => <li key={o.id} className="flex justify-between gap-2"><Link className="hover:underline" href={`${b}/procurement/${o.id}`}>{o.number} · {fmtDate(o.orderDate)}</Link><span className="flex items-center gap-2"><span className="tabular-nums">{money(o.total, o.currency)}</span><Badge tone={PO_STATUS[o.status][1]}>{PO_STATUS[o.status][0]}</Badge></span></li>)}</ul></CardContent></Card>
        <Card><CardHeader><CardTitle>Invoices</CardTitle></CardHeader><CardContent><ul className="space-y-1 text-sm">{p.invoices.length === 0 && <li className="text-muted-foreground">None.</li>}{p.invoices.map((i) => <li key={i.id} className="flex justify-between gap-2"><Link className="hover:underline" href={`${b}/invoices/${i.id}`}>{i.invoiceNumber} · {fmtDate(i.invoiceDate)}</Link><span className="flex items-center gap-2"><span className="tabular-nums">{money(i.total, i.currency)}</span><Badge tone={SINV_STATUS[i.status][1]}>{SINV_STATUS[i.status][0]}</Badge></span></li>)}</ul></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Recent payments</CardTitle></CardHeader><CardContent><ul className="space-y-1 text-sm">{p.transactions.length === 0 && <li className="text-muted-foreground">None.</li>}{p.transactions.slice(0, 30).map((t) => <li key={t.id} className="flex justify-between gap-2"><span>{fmtDate(t.date)} · {t.description}{t.department ? ` · ${t.department.name}` : ""}</span><span className="tabular-nums">{money(t.amount, t.currency)}</span></li>)}</ul></CardContent></Card>
    </div>
  );
}
