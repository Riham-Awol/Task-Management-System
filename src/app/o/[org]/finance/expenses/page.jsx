import { Plus } from "lucide-react";
import { pageCtx, str } from "@/lib/page";
import { loadExpenses, financeFormOpts, financePerms } from "@/lib/finance-page";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/components/app/filters";
import { ExpensesTable } from "@/components/finance/tables";
import { ExpenseDialog } from "@/components/finance/forms";
import { EXPENSE_STATUSES } from "@/lib/constants";
import { money } from "@/lib/utils";

export default async function ExpensesPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const [expenses, opts] = await Promise.all([loadExpenses(ctx, { status: str(sp.status), projectId: str(sp.project), categoryId: str(sp.category), mine: sp.mine === "1" }), financeFormOpts(ctx)]);
  const perms = financePerms(ctx);
  const byCur = {};
  for (const e of expenses.filter((x) => x.status === "PENDING")) byCur[e.currency] = (byCur[e.currency] || 0) + Number(e.amount);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={[{ name: "status", label: "Status", options: Object.entries(EXPENSE_STATUSES).map(([value, label]) => ({ value, label })) }, { name: "project", label: "Project", options: opts.expense.projects }, { name: "category", label: "Category", options: opts.expense.categories }, { name: "mine", label: "Submitted by", options: [{ value: "1", label: "Me" }] }]} />
        {perms.submit && <ExpenseDialog orgSlug={ctx.org.slug} {...opts.expense} trigger={<Button size="sm"><Plus /> Submit expense</Button>} />}
      </div>
      {Object.keys(byCur).length > 0 && <p className="text-sm text-muted-foreground">Pending approval: {Object.entries(byCur).map(([c, v]) => money(v, c)).join(" · ")}{ctx.settings.expenseAutoApproveBelow > 0 && ` · expenses below ${ctx.settings.expenseAutoApproveBelow} are auto-approved`}</p>}
      <div className="overflow-hidden rounded-lg border bg-white"><ExpensesTable expenses={expenses} orgSlug={ctx.org.slug} perms={perms} formOpts={opts.expense} /></div>
    </div>
  );
}
