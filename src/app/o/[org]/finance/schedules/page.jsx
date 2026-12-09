import { pageCtx, str } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { loadSchedules, financeFormOpts, financePerms } from "@/lib/finance-page";
import { Forbidden } from "@/components/app/forbidden";
import { FilterBar } from "@/components/app/filters";
import { SchedulesTable } from "@/components/finance/tables";
import { SCHEDULE_STATUSES } from "@/lib/constants";

export default async function SchedulesPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view")) return <Forbidden />;
  const sp = await searchParams;
  const [all, opts] = await Promise.all([loadSchedules(ctx, { projectId: str(sp.project) }), financeFormOpts(ctx)]);
  const schedules = sp.status ? all.filter((s) => s.status === sp.status) : all;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(SCHEDULE_STATUSES).map(([value, label]) => ({ value, label })) }, { name: "project", label: "Project", options: opts.payment.projects }]} />
        <p className="text-xs text-muted-foreground">Create schedules from a project’s Finance tab.</p>
      </div>
      <div className="overflow-hidden rounded-lg border bg-white"><SchedulesTable schedules={schedules} orgSlug={ctx.org.slug} canManage={financePerms(ctx).manage} paymentOpts={opts.payment} showProject /></div>
    </div>
  );
}
