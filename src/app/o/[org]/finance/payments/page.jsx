import { Plus } from "lucide-react";
import { pageCtx, str } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { loadPayments, financeFormOpts, financePerms } from "@/lib/finance-page";
import { Forbidden } from "@/components/app/forbidden";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/app/filters";
import { PaymentsTable } from "@/components/finance/tables";
import { PaymentDialog } from "@/components/finance/forms";
import { PAYMENT_STATUSES } from "@/lib/constants";

export default async function PaymentsPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view")) return <Forbidden />;
  const sp = await searchParams;
  const [payments, opts] = await Promise.all([loadPayments(ctx, { status: str(sp.status), projectId: str(sp.project) }), financeFormOpts(ctx)]);
  const perms = financePerms(ctx);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(PAYMENT_STATUSES).map(([value, label]) => ({ value, label })) }, { name: "project", label: "Project", options: opts.payment.projects }]} />
        {perms.manage && <PaymentDialog orgSlug={ctx.org.slug} opts={opts.payment} trigger={<Button size="sm"><Plus /> Record payment</Button>} />}
      </div>
      <div className="overflow-hidden rounded-lg border bg-white"><PaymentsTable payments={payments} orgSlug={ctx.org.slug} canManage={perms.manage} /></div>
    </div>
  );
}
