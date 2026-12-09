import Link from "next/link";
import { Plus } from "lucide-react";
import { pageCtx, str } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { loadInvoices } from "@/lib/finance-page";
import { Forbidden } from "@/components/app/forbidden";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/app/filters";
import { InvoicesTable } from "@/components/finance/tables";
import { INVOICE_STATUSES } from "@/lib/constants";

export default async function InvoicesPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view")) return <Forbidden />;
  const sp = await searchParams;
  const [invoices, clients] = await Promise.all([loadInvoices(ctx, { status: str(sp.status), clientId: str(sp.client) }), prisma.client.findMany({ where: { orgId: ctx.orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } })]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(INVOICE_STATUSES).map(([value, label]) => ({ value, label })) }, { name: "client", label: "Client", options: clients.map((c) => ({ value: c.id, label: c.name })) }]} />
        {hasPerm(ctx, "finance.manage") && <Button asChild size="sm"><Link href={`/o/${ctx.org.slug}/finance/invoices/new`}><Plus /> New invoice</Link></Button>}
      </div>
      <div className="overflow-hidden rounded-lg border bg-white"><InvoicesTable invoices={invoices} base={`/o/${ctx.org.slug}`} /></div>
    </div>
  );
}
