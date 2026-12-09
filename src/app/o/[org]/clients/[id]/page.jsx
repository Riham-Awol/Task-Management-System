import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Archive, UserPlus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { loadInvoices, loadPayments } from "@/lib/finance-page";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Forbidden } from "@/components/app/forbidden";
import { ProjectStatusBadge } from "@/components/app/badges";
import { ClientDialog } from "@/components/app/client-form";
import { ConfirmAction } from "@/components/app/confirm";
import { InvoicesTable, PaymentsTable } from "@/components/finance/tables";
import { archiveClientAction } from "@/server/actions/projects";
import { money, fmtDate, serialize } from "@/lib/utils";

export default async function ClientPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "client.manage") && !hasPerm(ctx, "finance.view")) return <Forbidden />;
  const c = await prisma.client.findFirst({ where: { id, orgId: ctx.orgId }, include: { projects: { orderBy: { createdAt: "desc" } }, portalUsers: { include: { user: { select: { name: true, email: true } } } } } });
  if (!c) notFound();
  const fin = hasPerm(ctx, "finance.view");
  const [invoices, payments] = fin ? await Promise.all([loadInvoices(ctx, { clientId: c.id }), loadPayments(ctx, { clientId: c.id })]) : [[], []];
  const totals = {};
  for (const i of invoices.filter((x) => !["DRAFT", "CANCELLED"].includes(x.status))) { const t = (totals[i.currency] ||= { invoiced: 0, paid: 0, balance: 0 }); t.invoiced += Number(i.total); t.paid += i.paid; t.balance += i.balance; }
  const manage = hasPerm(ctx, "client.manage");
  return (
    <div className="space-y-6">
      <PageHeader title={c.name} description={[c.companyName, c.email, c.phone].filter(Boolean).join(" · ") || "No contact details"} actions={manage && <>
        <ClientDialog orgSlug={ctx.org.slug} client={serialize(c)} trigger={<Button variant="outline" size="sm"><Pencil /> Edit</Button>} />
        {hasPerm(ctx, "member.manage") && <Button asChild variant="outline" size="sm"><Link href={`/o/${ctx.org.slug}/settings/members?inviteClient=${c.id}`}><UserPlus /> Invite portal user</Link></Button>}
        <ConfirmAction trigger={<Button variant="ghost" size="sm"><Archive /> {c.archivedAt ? "Restore" : "Archive"}</Button>} title={c.archivedAt ? "Restore client?" : "Archive client?"} action={archiveClientAction} orgSlug={ctx.org.slug} buildInput={() => ({ id: c.id, archive: !c.archivedAt })} success="Saved" />
      </>}>{c.archivedAt && <Badge tone="slate" className="mt-2">Archived</Badge>}</PageHeader>
      {fin && Object.keys(totals).length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {Object.entries(totals).map(([cur, t]) => <Card key={cur}><CardContent className="space-y-1 pt-4 text-sm"><div className="text-xs font-semibold text-muted-foreground">Statement ({cur})</div><div className="flex justify-between"><span>Invoiced</span><span className="tabular-nums">{money(t.invoiced, cur)}</span></div><div className="flex justify-between text-emerald-700"><span>Paid</span><span className="tabular-nums">{money(t.paid, cur)}</span></div><div className="flex justify-between font-semibold"><span>Balance</span><span className="tabular-nums">{money(t.balance, cur)}</span></div></CardContent></Card>)}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Projects ({c.projects.length})</CardTitle></CardHeader>
          <CardContent>{c.projects.length === 0 ? <p className="text-sm text-muted-foreground">No projects yet.</p> : <ul className="divide-y">{c.projects.map((p) => <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm"><Link href={`/o/${ctx.org.slug}/projects/${p.id}`} className="font-medium hover:text-primary">{p.name}</Link><span className="flex items-center gap-2">{p.clientPortalEnabled && <Badge tone="indigo">Shared</Badge>}<ProjectStatusBadge status={p.status} /><span className="text-xs text-muted-foreground">{fmtDate(p.deadline)}</span></span></li>)}</ul>}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Portal users</CardTitle></CardHeader>
          <CardContent>
            {c.portalUsers.length === 0 ? <p className="text-sm text-muted-foreground">No portal users. Invite someone with the Client role and link them to this client.</p> : <ul className="space-y-1.5 text-sm">{c.portalUsers.map((m) => <li key={m.id}>{m.user.name}<div className="text-xs text-muted-foreground">{m.user.email} · {m.status.toLowerCase()}</div></li>)}</ul>}
            <p className="mt-3 text-xs text-muted-foreground">Clients see only projects with “Share with client portal” enabled.</p>
            {c.address && <div className="mt-4 border-t pt-3 text-sm"><div className="text-xs text-muted-foreground">Address</div><p className="whitespace-pre-wrap">{c.address}</p></div>}
            {c.taxId && <div className="mt-2 text-sm"><span className="text-xs text-muted-foreground">Tax ID</span> {c.taxId}</div>}
            {c.notes && <div className="mt-2 text-sm"><div className="text-xs text-muted-foreground">Notes</div><p className="whitespace-pre-wrap">{c.notes}</p></div>}
          </CardContent>
        </Card>
      </div>
      {fin && <Card><CardHeader><CardTitle>Invoices</CardTitle></CardHeader><CardContent className="p-0"><InvoicesTable invoices={invoices} base={`/o/${ctx.org.slug}`} /></CardContent></Card>}
      {fin && <Card><CardHeader><CardTitle>Payments</CardTitle></CardHeader><CardContent className="p-0"><PaymentsTable payments={payments} orgSlug={ctx.org.slug} canManage={false} /></CardContent></Card>}
    </div>
  );
}
