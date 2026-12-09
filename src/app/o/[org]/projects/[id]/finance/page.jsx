import Link from "next/link";
import { Plus, AlertTriangle } from "lucide-react";
import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { projectFinancials } from "@/server/finance";
import { loadInvoices, loadPayments, loadSchedules, loadExpenses, financeFormOpts, financePerms } from "@/lib/finance-page";
import { budgetAlertLabel } from "@/lib/calc/budget";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Stat, Progress, Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Forbidden } from "@/components/app/forbidden";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { InvoicesTable, PaymentsTable, SchedulesTable, ExpensesTable } from "@/components/finance/tables";
import { PaymentDialog, ScheduleDialog, ExpenseDialog } from "@/components/finance/forms";
import { money, fmtDate, fmtDateTime, serialize } from "@/lib/utils";

export default async function ProjectFinancePage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "finance.view")) return <Forbidden />;
  const p = await loadProject(ctx, id);
  const [{ fin: f }, invoices, payments, schedules, expenses, opts, changes, alerts, milestones] = await Promise.all([
    projectFinancials(ctx, p.id),
    loadInvoices(ctx, { projectId: p.id }),
    loadPayments(ctx, { projectId: p.id }),
    loadSchedules(ctx, { projectId: p.id }),
    loadExpenses(ctx, { projectId: p.id }),
    financeFormOpts(ctx, { projectId: p.id }),
    prisma.budgetChange.findMany({ where: { projectId: p.id }, orderBy: { createdAt: "desc" } }),
    prisma.budgetAlert.findMany({ where: { projectId: p.id }, orderBy: { triggeredAt: "desc" } }),
    prisma.milestone.findMany({ where: { projectId: p.id }, select: { id: true, title: true } }),
  ]);
  const names = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: changes.map((c) => c.changedById) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const perms = financePerms(ctx);
  const base = `/o/${ctx.org.slug}`;
  const c = p.currency;
  const pct = (v) => (v === null ? "n/a" : `${v}%`);
  const project = serialize({ id: p.id, currency: p.currency });
  const msOpts = milestones.map((m) => ({ value: m.id, label: m.title }));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2">
        {perms.manage && <Button asChild size="sm" variant="outline"><Link href={`${base}/finance/invoices/new?project=${p.id}`}><Plus /> Invoice</Link></Button>}
        {perms.manage && <ScheduleDialog orgSlug={ctx.org.slug} project={project} milestones={msOpts} trigger={<Button size="sm" variant="outline"><Plus /> Schedule payment</Button>} />}
        {perms.manage && <PaymentDialog orgSlug={ctx.org.slug} opts={opts.payment} defaults={{ projectId: p.id, clientId: p.clientId || "", currency: c }} trigger={<Button size="sm" variant="outline"><Plus /> Record payment</Button>} />}
        {perms.submit && <ExpenseDialog orgSlug={ctx.org.slug} {...opts.expense} defaults={{ projectId: p.id, currency: c }} trigger={<Button size="sm"><Plus /> Expense</Button>} />}
      </div>
      {f.missingRates.length > 0 && <Alert tone="amber" title="Missing exchange rates">Records in {f.missingRates.join(", ")} cannot be converted to {c} and are excluded. Add rates under Finance → Exchange rates.</Alert>}
      {alerts.length > 0 && (
        <Alert tone="red" title="Budget alerts"><ul className="mt-1 space-y-0.5">{alerts.map((a) => <li key={a.id} className="flex items-center gap-1.5"><AlertTriangle className="size-3.5" />{budgetAlertLabel(a.kind)} · since {fmtDate(a.triggeredAt)}</li>)}</ul></Alert>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Contract value" value={money(f.contractValue, c)} />
        <Stat label="Total invoiced" value={money(f.totalInvoiced, c)} hint={`${money(f.uninvoiced, c)} not yet invoiced`} />
        <Stat label="Collected" value={money(f.collected, c)} hint={`Collection rate ${pct(f.collectionRate)}`} tone="green" />
        <Stat label="Outstanding" value={money(f.outstanding, c)} tone={f.outstanding > 0 ? "amber" : undefined} hint="Invoiced − allocated payments" />
        <Stat label="Unpaid contract" value={money(f.unpaidContract, c)} hint="Contract − collected" />
        <Stat label="Recognized revenue" value={money(f.recognizedRevenue, c)} hint="Issued invoices + unallocated payments" />
        <Stat label="Budget" value={money(f.budget, c)} />
        <Stat label="Actual cost" value={money(f.actualCost, c)} hint={`Approved expenses only · ${money(f.pendingExpenses, c)} pending`} />
        <Stat label="Remaining budget" value={money(f.remainingBudget, c)} tone={f.remainingBudget < 0 ? "red" : undefined} />
        <Stat label="Estimated profit" value={money(f.estimatedProfit, c)} hint={`Est. margin ${pct(f.estimatedMargin)}`} />
        <Stat label="Actual profit" value={money(f.actualProfit, c)} hint={`Margin ${pct(f.profitMargin)}`} tone={f.actualProfit < 0 ? "red" : "green"} />
        <Stat label="Cash profit" value={money(f.cashProfit, c)} hint={`Collected − actual cost · ${pct(f.cashMargin)}`} tone={f.cashProfit < 0 ? "red" : undefined} />
      </div>
      <Card>
        <CardContent className="pt-5">
          <div className="mb-1 flex justify-between text-sm"><span className="font-medium">Budget utilization</span><span className="tabular-nums">{f.budgetUtilization === null ? "No budget set" : `${f.budgetUtilization}% of ${money(f.budget, c)}`}</span></div>
          <Progress value={f.budgetUtilization || 0} tone={f.budgetUtilization > 100 ? "red" : f.budgetUtilization >= 75 ? "amber" : "green"} className="h-3" />
          <p className="mt-2 text-xs text-muted-foreground">Alerts at {(ctx.settings.budgetThresholds || []).join("%, ")}% and when the deadline is within {ctx.settings.deadlineWarningDays} days with less than {ctx.settings.lowRemainingBudgetPct}% budget remaining.</p>
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>Payment schedule</CardTitle></CardHeader><CardContent className="p-0"><SchedulesTable schedules={schedules} orgSlug={ctx.org.slug} canManage={perms.manage} project={project} milestones={msOpts} paymentOpts={opts.payment} /></CardContent></Card>
      <Card><CardHeader><CardTitle>Invoices</CardTitle></CardHeader><CardContent className="p-0"><InvoicesTable invoices={invoices} base={base} showProject={false} /></CardContent></Card>
      <Card><CardHeader><CardTitle>Payments received</CardTitle></CardHeader><CardContent className="p-0"><PaymentsTable payments={payments} orgSlug={ctx.org.slug} canManage={perms.manage} showProject={false} /></CardContent></Card>
      <Card><CardHeader><CardTitle>Expenses</CardTitle></CardHeader><CardContent className="p-0"><ExpensesTable expenses={expenses} orgSlug={ctx.org.slug} perms={perms} formOpts={{ ...opts.expense, defaults: { projectId: p.id } }} showProject={false} /></CardContent></Card>
      <Card>
        <CardHeader><CardTitle>Budget & contract change history</CardTitle></CardHeader>
        <CardContent className="p-0">
          {changes.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No changes since the project was created.</p> : (
            <Table>
              <THead><TR><TH>When</TH><TH>Field</TH><TH className="text-right">Previous</TH><TH className="text-right">New</TH><TH>By</TH><TH>Reason</TH></TR></THead>
              <TBody>{changes.map((ch) => <TR key={ch.id}><TD className="whitespace-nowrap text-sm">{fmtDateTime(ch.createdAt)}</TD><TD className="text-sm">{ch.field}</TD><TD className="text-right tabular-nums">{money(ch.previousAmount, c)}</TD><TD className="text-right tabular-nums">{money(ch.newAmount, c)}</TD><TD className="text-sm">{names[ch.changedById]}</TD><TD className="text-sm text-muted-foreground">{ch.reason || "—"}</TD></TR>)}</TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
