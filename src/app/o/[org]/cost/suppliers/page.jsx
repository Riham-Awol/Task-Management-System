import Link from "next/link";
import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { costPerms } from "@/lib/cost-page";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { Forbidden } from "@/components/app/forbidden";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { SupplierDialog } from "@/components/cost/forms";
import { money } from "@/lib/utils";

export default async function SuppliersPage({ params }) {
  const ctx = await pageCtx(params);
  const perms = costPerms(ctx);
  if (!perms.all) return <Forbidden message="Supplier profiles need organization-wide cost access." />;
  const since = new Date(Date.now() - 365 * 86400000);
  const [suppliers, spend, issues] = await Promise.all([
    prisma.supplier.findMany({ where: { orgId: ctx.orgId, deletedAt: null }, orderBy: { name: "asc" } }),
    prisma.spendTransaction.groupBy({ by: ["supplierId"], where: { orgId: ctx.orgId, deletedAt: null, date: { gte: since }, supplierId: { not: null } }, _sum: { baseAmount: true }, _count: true }),
    prisma.supplierInvoice.groupBy({ by: ["supplierId"], where: { orgId: ctx.orgId, status: "DISCREPANCY" }, _count: true }),
  ]);
  const s12 = Object.fromEntries(spend.map((s) => [s.supplierId, s]));
  const iss = Object.fromEntries(issues.map((s) => [s.supplierId, s._count]));
  const rows = suppliers.map((s) => ({ ...s, spend: Number(s12[s.id]?._sum.baseAmount || 0), tx: s12[s.id]?._count || 0, issues: iss[s.id] || 0 })).sort((a, b) => b.spend - a.spend);
  const c = ctx.org.baseCurrency;
  return (
    <div className="space-y-4">
      <div className="flex justify-end">{(perms.manage || perms.procure) && <SupplierDialog orgSlug={ctx.org.slug} trigger={<Button size="sm"><Plus /> Add supplier</Button>} />}</div>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Supplier</TH><TH>Category</TH><TH>Tax ID</TH><TH>Terms</TH><TH className="text-right">Spend, 12 months</TH><TH className="text-right">Transactions</TH><TH className="text-right">Invoices needing review</TH><TH className="text-right">Rating</TH></TR></THead>
          <TBody>
            {rows.length === 0 && <TR><TD colSpan={8} className="py-8 text-center text-muted-foreground">No suppliers yet.</TD></TR>}
            {rows.map((s) => (
              <TR key={s.id}>
                <TD><Link className="font-medium hover:underline" href={`/o/${ctx.org.slug}/cost/suppliers/${s.id}`}>{s.name}</Link></TD>
                <TD>{CATEGORY_LABELS[s.category]}</TD>
                <TD className="text-sm">{s.taxId || "—"}</TD>
                <TD className="text-sm">{s.paymentTerms || "—"}</TD>
                <TD className="text-right tabular-nums">{money(s.spend, c)}</TD>
                <TD className="text-right">{s.tx}</TD>
                <TD className={`text-right ${s.issues ? "text-red-600" : ""}`}>{s.issues}</TD>
                <TD className="text-right">{s.rating ? `${s.rating}/5` : "—"}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
