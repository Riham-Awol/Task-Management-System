import Link from "next/link";
import { Plus, Building2 } from "lucide-react";
import { pageCtx, str } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { loadInvoices } from "@/lib/finance-page";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { FilterBar } from "@/components/app/filters";
import { Forbidden } from "@/components/app/forbidden";
import { ClientDialog } from "@/components/app/client-form";
import { money } from "@/lib/utils";

export const metadata = { title: "Clients" };

export default async function ClientsPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "client.manage") && !hasPerm(ctx, "finance.view")) return <Forbidden />;
  const sp = await searchParams;
  const q = str(sp.q);
  const clients = await prisma.client.findMany({
    where: { orgId: ctx.orgId, archivedAt: sp.archived === "1" ? { not: null } : null, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { companyName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}) },
    include: { _count: { select: { projects: true, portalUsers: true } } },
    orderBy: { name: "asc" },
  });
  const fin = hasPerm(ctx, "finance.view");
  const invoices = fin ? await loadInvoices(ctx) : [];
  const bal = {};
  for (const i of invoices) if (i.balance > 0) (bal[i.clientId] ||= {})[i.currency] = (bal[i.clientId][i.currency] || 0) + i.balance;
  const manage = hasPerm(ctx, "client.manage");
  return (
    <div>
      <PageHeader title="Clients" description="Client accounts, their projects, billing and portal access." actions={manage && <ClientDialog orgSlug={ctx.org.slug} baseCurrency={ctx.org.baseCurrency} trigger={<Button><Plus /> New client</Button>} />} />
      <FilterBar className="mb-4" filters={[{ name: "q", label: "Search clients…", type: "search" }, { name: "archived", label: "Show", options: [{ value: "1", label: "Archived clients" }] }]} />
      {clients.length === 0 ? <EmptyState icon={Building2} title="No clients" description="Add clients to link projects, issue invoices and give them portal access." /> : (
        <div className="overflow-hidden rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>Client</TH><TH>Contact</TH><TH className="text-right">Projects</TH><TH className="text-right">Portal users</TH>{fin && <TH className="text-right">Outstanding</TH>}</TR></THead>
            <TBody>{clients.map((c) => (
              <TR key={c.id}>
                <TD><Link href={`/o/${ctx.org.slug}/clients/${c.id}`} className="font-medium hover:text-primary">{c.name}</Link>{c.companyName && <div className="text-xs text-muted-foreground">{c.companyName}</div>}</TD>
                <TD className="text-sm">{c.email || "—"}{c.phone && <div className="text-xs text-muted-foreground">{c.phone}</div>}</TD>
                <TD className="text-right tabular-nums">{c._count.projects}</TD>
                <TD className="text-right tabular-nums">{c._count.portalUsers}</TD>
                {fin && <TD className="text-right tabular-nums">{bal[c.id] ? Object.entries(bal[c.id]).map(([cur, v]) => <div key={cur}>{money(v, cur)}</div>) : "—"}</TD>}
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
