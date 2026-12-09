import { pageCtx } from "@/lib/page";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { Forbidden } from "@/components/app/forbidden";
import { Alert } from "@/components/ui/misc";
import { PurchaseOrderForm } from "@/components/cost/forms";

export default async function NewPoPage({ params }) {
  const ctx = await pageCtx(params);
  if (!costPerms(ctx).procure) return <Forbidden />;
  const opts = await costFormOpts(ctx);
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">New purchase order</h2>
      {opts.suppliers.length === 0 && <Alert>Add a supplier first (Suppliers tab or import).</Alert>}
      <PurchaseOrderForm orgSlug={ctx.org.slug} opts={opts} />
    </div>
  );
}
