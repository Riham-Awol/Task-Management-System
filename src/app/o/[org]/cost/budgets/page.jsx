import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { budgetsWithSpend } from "@/server/cost/spend";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { CATEGORY_LABELS } from "@/lib/cost/labels";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmAction } from "@/components/app/confirm";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { BudgetDialog } from "@/components/cost/forms";
import { deleteBudgetAction } from "@/server/actions/cost";
import { money, fmtDate, serialize } from "@/lib/utils";

export default async function BudgetsPage({ params }) {
  const ctx = await pageCtx(params);
  const [rows, opts] = await Promise.all([budgetsWithSpend(ctx), costFormOpts(ctx)]);
  const perms = costPerms(ctx);
  const c = ctx.org.baseCurrency;
  return (
    <div className="space-y-4">
      <div className="flex justify-between gap-3">
        <p className="text-sm text-muted-foreground">Actuals are summed from the spend ledger for each budget's period, department, branch and category.</p>
        {perms.manage && <BudgetDialog orgSlug={ctx.org.slug} opts={opts} trigger={<Button size="sm"><Plus /> New budget</Button>} />}
      </div>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Budget</TH><TH>Scope</TH><TH>Period</TH><TH className="text-right">Budget</TH><TH className="text-right">Actual</TH><TH className="text-right">Remaining</TH><TH>Used</TH><TH /></TR></THead>
          <TBody>
            {rows.length === 0 && <TR><TD colSpan={8} className="py-8 text-center text-muted-foreground">No budgets yet.</TD></TR>}
            {rows.map((b) => (
              <TR key={b.id}>
                <TD className="font-medium">{b.name}</TD>
                <TD className="text-sm">{[b.departmentName || "All departments", b.branch?.name, b.category && CATEGORY_LABELS[b.category]].filter(Boolean).join(" · ")}</TD>
                <TD className="whitespace-nowrap text-sm">{fmtDate(b.periodStart)} – {fmtDate(b.periodEnd)}</TD>
                <TD className="text-right tabular-nums">{money(b.amount, c)}</TD>
                <TD className="text-right tabular-nums">{money(b.spent, c)}</TD>
                <TD className={`text-right tabular-nums ${b.remaining < 0 ? "text-red-600" : ""}`}>{money(b.remaining, c)}</TD>
                <TD><Badge tone={b.utilizationPct > 100 ? "red" : b.utilizationPct > 85 ? "amber" : "green"}>{b.utilizationPct ?? 0}%</Badge></TD>
                <TD className="whitespace-nowrap text-right">
                  {perms.manage && <BudgetDialog orgSlug={ctx.org.slug} opts={opts} budget={serialize(b)} trigger={<Button variant="ghost" size="sm">Edit</Button>} />}
                  {perms.manage && <ConfirmAction trigger={<Button variant="ghost" size="sm">Delete</Button>} title="Delete budget" description={b.name} destructive action={deleteBudgetAction} orgSlug={ctx.org.slug} input={b.id} success="Deleted" />}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
