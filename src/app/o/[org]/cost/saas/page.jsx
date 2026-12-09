import Link from "next/link";
import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { listSubscriptions } from "@/server/cost/spend";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Stat, Alert } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { SubscriptionDialog } from "@/components/cost/forms";
import { money, fmtDate } from "@/lib/utils";

export default async function SaasPage({ params }) {
  const ctx = await pageCtx(params);
  const [data, opts] = await Promise.all([listSubscriptions(ctx), costFormOpts(ctx)]);
  const perms = costPerms(ctx);
  const c = ctx.org.baseCurrency;
  const anyActivity = data.rows.some((r) => r.activityKnown > 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Monthly SaaS cost" value={money(data.totals.monthly, c)} hint={`${money(data.totals.monthly * 12, c)} per year`} />
        <Stat label="Seats assigned" value={`${data.totals.assigned} / ${data.totals.seats}`} />
        <Stat label="Renewing in 30 days" value={data.totals.renewing30} tone={data.totals.renewing30 ? "amber" : undefined} />
        <Stat label="Subscriptions" value={data.rows.filter((r) => r.status === "ACTIVE").length} />
      </div>
      {!anyActivity && data.rows.length > 0 && <Alert tone="blue" title="License activity is unknown">No usage data has been imported or connected, so CostIQ does not claim any license is inactive. Import a "License assignments & activity" file (export from each vendor's admin console) to enable inactivity detection.</Alert>}
      {data.missingRates.length > 0 && <Alert>No exchange rate for {data.missingRates.join(", ")}; those subscriptions are excluded from totals.</Alert>}
      <div className="flex justify-end">{perms.manage && <SubscriptionDialog orgSlug={ctx.org.slug} opts={opts} trigger={<Button size="sm"><Plus /> Add subscription</Button>} />}</div>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Subscription</TH><TH>Department</TH><TH className="text-right">Cost</TH><TH className="text-right">Monthly ({c})</TH><TH>Seats</TH><TH>Usage data</TH><TH>Renewal</TH><TH>Status</TH></TR></THead>
          <TBody>
            {data.rows.length === 0 && <TR><TD colSpan={8} className="py-8 text-center text-muted-foreground">No subscriptions recorded.</TD></TR>}
            {data.rows.map((s) => (
              <TR key={s.id}>
                <TD><Link className="font-medium hover:underline" href={`/o/${ctx.org.slug}/cost/saas/${s.id}`}>{s.name}</Link><div className="text-xs text-muted-foreground">{s.vendor}{s.functionTag ? ` · ${s.functionTag}` : ""}{s.isDemo ? " · demo" : ""}</div></TD>
                <TD>{s.department?.name || "—"}</TD>
                <TD className="text-right tabular-nums">{money(s.cost, s.currency)}/{s.billingCycle === "ANNUAL" ? "yr" : "mo"}</TD>
                <TD className="text-right tabular-nums">{s.monthlyBase === null ? "—" : money(s.monthlyBase, c)}</TD>
                <TD className="whitespace-nowrap">{s.assigned} / {s.seatsPurchased}{s.unassigned > 0 && <Badge tone="amber" className="ml-1">{s.unassigned} unassigned</Badge>}{s.leaverLicenses > 0 && <Badge tone="red" className="ml-1">{s.leaverLicenses} former staff</Badge>}</TD>
                <TD className="text-sm">{s.activityKnown ? `${s.activityKnown} of ${s.assigned}` : <span className="text-muted-foreground">none</span>}</TD>
                <TD className="whitespace-nowrap text-sm">{s.renewalDate ? fmtDate(s.renewalDate) : "—"}{s.autoRenew && s.renewalDate ? " (auto)" : ""}</TD>
                <TD><Badge tone={s.status === "ACTIVE" ? "green" : "slate"}>{s.status.toLowerCase()}</Badge></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
