import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { listVerifications } from "@/server/cost/savings";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { VER_STATUS } from "@/lib/cost/labels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Stat } from "@/components/ui/misc";
import { FilterBar } from "@/components/app/filters";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Decision } from "@/components/cost/forms";
import { decideVerificationAction } from "@/server/actions/cost";
import { money, fmtDate } from "@/lib/utils";
import { D } from "@/lib/calc/money";

export default async function VerificationPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const status = VER_STATUS[sp.status] ? sp.status : undefined;
  const [rows, opts] = await Promise.all([listVerifications(ctx, { status }), costFormOpts(ctx)]);
  const perms = costPerms(ctx);
  const names = Object.fromEntries(opts.members.map((m) => [m.value, m.label]));
  const verified = rows.filter((v) => v.status === "VERIFIED");
  const sum = (k) => verified.reduce((s, v) => s.plus(D(v[k])), D(0)).toNumber();
  const c = ctx.org.baseCurrency;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Verified net savings" value={money(sum("netSavings"), c)} tone="green" />
        <Stat label="Annualized recurring (if sustained)" value={money(sum("annualizedRecurring"), c)} />
        <Stat label="One-time savings" value={money(sum("oneTimeSavings"), c)} />
        <Stat label="Implementation costs deducted" value={money(sum("implementationCost"), c)} />
      </div>
      <p className="text-sm text-muted-foreground">Net savings = verified expense reduction − implementation costs. Overlapping claims on the same cost are refused to prevent double counting.</p>
      <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(VER_STATUS).map(([value, [label]]) => ({ value, label })) }]} />
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Opportunity</TH><TH>Method</TH><TH>Period after change</TH><TH className="text-right">Monthly reduction</TH><TH className="text-right">Net savings</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>
            {rows.length === 0 && <TR><TD colSpan={7} className="py-8 text-center text-muted-foreground">No verifications yet.</TD></TR>}
            {rows.map((v) => {
              const canDecide = perms.verify && v.status === "PENDING" && v.submittedById !== ctx.userId && v.opportunity.ownerId !== ctx.userId;
              return (
                <TR key={v.id}>
                  <TD><Link className="font-medium hover:underline" href={`/o/${ctx.org.slug}/cost/opportunities/${v.opportunity.id}`}>#{v.opportunity.number} {v.opportunity.title}</Link><div className="text-xs text-muted-foreground">by {names[v.submittedById] || "—"}</div></TD>
                  <TD className="text-sm">{v.method === "SPEND_COMPARISON" ? "Ledger" : "Manual evidence"}</TD>
                  <TD className="whitespace-nowrap text-sm">{fmtDate(v.verifyStart)} – {fmtDate(v.verifyEnd)}</TD>
                  <TD className="text-right tabular-nums">{money(Number(v.monthlyReduction), v.currency)}</TD>
                  <TD className="text-right font-medium tabular-nums">{money(Number(v.netSavings), v.currency)}</TD>
                  <TD><Badge tone={VER_STATUS[v.status][1]}>{VER_STATUS[v.status][0]}</Badge></TD>
                  <TD className="whitespace-nowrap text-right">
                    {canDecide && <>
                      <Decision orgSlug={ctx.org.slug} action={decideVerificationAction} id={v.id} decision="VERIFIED" label="Verify savings" description={`Net ${money(Number(v.netSavings), v.currency)}`} trigger={<Button size="sm">Verify</Button>} success="Verified" />
                      <Decision orgSlug={ctx.org.slug} action={decideVerificationAction} id={v.id} decision="REJECTED" label="Reject verification" required trigger={<Button size="sm" variant="ghost">Reject</Button>} success="Rejected" />
                    </>}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
