import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { costScope } from "@/server/cost/common";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { Forbidden } from "@/components/app/forbidden";
import { SupplierInvoiceForm } from "@/components/cost/forms";
import { serialize } from "@/lib/utils";

export default async function NewInvoicePage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  if (!costPerms(ctx).procure) return <Forbidden />;
  const [opts, pos] = await Promise.all([
    costFormOpts(ctx),
    prisma.purchaseOrder.findMany({ where: costScope(ctx, { status: { in: ["APPROVED", "RECEIVED"] } }), orderBy: { orderDate: "desc" }, take: 200, include: { supplier: { select: { name: true } }, items: { orderBy: { order: "asc" } } } }),
  ]);
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Record supplier invoice</h2>
      <SupplierInvoiceForm orgSlug={ctx.org.slug} opts={opts} purchaseOrders={serialize(pos)} initialPoId={typeof sp.po === "string" ? sp.po : undefined} />
    </div>
  );
}
