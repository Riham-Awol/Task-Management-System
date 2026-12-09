import Link from "next/link";
import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { listOpportunities } from "@/server/cost/savings";
import { costFormOpts, costPerms, targetOptions } from "@/lib/cost-page";
import { OPP_STATUS, CATEGORY_LABELS } from "@/lib/cost/labels";
import { savingsBucket } from "@/lib/cost/savings";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FilterBar } from "@/components/app/filters";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { OpportunityDialog } from "@/components/cost/forms";
import { money } from "@/lib/utils";
import { D } from "@/lib/calc/money";

export default async function OpportunitiesPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const status = OPP_STATUS[sp.status] ? sp.status : undefined;
  const [rows, opts, targets] = await Promise.all([listOpportunities(ctx, { status }), costFormOpts(ctx), targetOptions(ctx)]);
  const perms = costPerms(ctx);
  const c = ctx.org.baseCurrency;
  const names = Object.fromEntries(opts.members.map((m) => [m.value, m.label]));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(OPP_STATUS).map(([value, [label]]) => ({ value, label })) }]} />
        {perms.savings && <OpportunityDialog orgSlug={ctx.org.slug} opts={opts} targets={targets} trigger={<Button size="sm"><Plus /> New opportunity</Button>} />}
      </div>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>#</TH><TH>Opportunity</TH><TH>Department</TH><TH>Owner</TH><TH>Status</TH><TH className="text-right">Estimate / yr</TH><TH className="text-right">Verified net</TH></TR></THead>
          <TBody>
            {rows.length === 0 && <TR><TD colSpan={7} className="py-8 text-center text-muted-foreground">No opportunities yet. Create one from a leakage finding or manually.</TD></TR>}
            {rows.map((o) => {
              const verified = o.verifications.reduce((s, v) => s.plus(D(v.netSavings)), D(0));
              return (
                <TR key={o.id}>
                  <TD className="tabular-nums text-muted-foreground">#{o.number}</TD>
                  <TD><Link className="font-medium hover:underline" href={`/o/${ctx.org.slug}/cost/opportunities/${o.id}`}>{o.title}</Link><div className="text-xs text-muted-foreground">{CATEGORY_LABELS[o.category]}</div></TD>
                  <TD>{o.department?.name || "—"}</TD>
                  <TD>{names[o.ownerId] || "Unassigned"}</TD>
                  <TD><Badge tone={OPP_STATUS[o.status][1]}>{OPP_STATUS[o.status][0]}</Badge></TD>
                  <TD className={`text-right tabular-nums ${savingsBucket(o.status) === "excluded" ? "text-muted-foreground line-through" : ""}`}>{money(D(o.estimatedMonthlySavings).times(12).toNumber(), c)}</TD>
                  <TD className="text-right tabular-nums font-medium text-emerald-700">{verified.gt(0) ? money(verified.toNumber(), c) : "—"}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
