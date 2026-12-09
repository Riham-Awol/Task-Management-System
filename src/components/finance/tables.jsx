"use client";
import Link from "next/link";
import { Check, X, Pencil, Trash2, Ban, MoreHorizontal } from "lucide-react";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownTrigger, DropdownContent, DropdownItem } from "@/components/ui/dropdown";
import { InvoiceBadge, PaymentBadge, ScheduleBadge, ExpenseBadge } from "@/components/app/badges";
import { ConfirmAction } from "@/components/app/confirm";
import { ExpenseDecision, ExpenseDialog, PaymentStatusAction, ScheduleDialog, PaymentDialog } from "@/components/finance/forms";
import { UploadButton } from "@/components/app/files";
import * as F from "@/server/actions/finance";
import { SCHEDULE_TYPES, PAYMENT_METHODS } from "@/lib/constants";
import { money, fmtDate } from "@/lib/utils";

const Empty = ({ children }) => <p className="px-4 py-6 text-center text-sm text-muted-foreground">{children}</p>;

export function InvoicesTable({ invoices, base, showProject = true }) {
  if (!invoices.length) return <Empty>No invoices.</Empty>;
  return (
    <Table>
      <THead><TR><TH>Number</TH><TH>Client</TH>{showProject && <TH>Project</TH>}<TH>Issued</TH><TH>Due</TH><TH>Status</TH><TH className="text-right">Total</TH><TH className="text-right">Paid</TH><TH className="text-right">Balance</TH></TR></THead>
      <TBody>
        {invoices.map((i) => (
          <TR key={i.id}>
            <TD><Link href={`${base}/finance/invoices/${i.id}`} className="font-medium hover:text-primary">{i.number}</Link></TD>
            <TD className="text-sm">{i.client.name}</TD>
            {showProject && <TD className="text-sm">{i.project?.name || "—"}</TD>}
            <TD className="whitespace-nowrap text-sm">{fmtDate(i.issueDate)}</TD>
            <TD className="whitespace-nowrap text-sm">{fmtDate(i.dueDate)}</TD>
            <TD><InvoiceBadge status={i.derivedStatus} /></TD>
            <TD className="text-right tabular-nums">{money(i.total, i.currency)}</TD>
            <TD className="text-right tabular-nums text-emerald-700">{money(i.paid, i.currency)}</TD>
            <TD className="text-right font-medium tabular-nums">{money(i.balance, i.currency)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export function PaymentsTable({ payments, orgSlug, canManage, showProject = true }) {
  if (!payments.length) return <Empty>No payments recorded.</Empty>;
  return (
    <Table>
      <THead><TR><TH>Date</TH><TH>Client</TH>{showProject && <TH>Project</TH>}<TH>Allocated to</TH><TH>Method / ref</TH><TH>Status</TH><TH className="text-right">Amount</TH><TH>Recorded by</TH>{canManage && <TH />}</TR></THead>
      <TBody>
        {payments.map((p) => (
          <TR key={p.id}>
            <TD className="whitespace-nowrap text-sm">{fmtDate(p.receivedAt)}</TD>
            <TD className="text-sm">{p.client?.name || "—"}</TD>
            {showProject && <TD className="text-sm">{p.project?.name || "—"}</TD>}
            <TD className="text-sm">{p.invoice ? <Link className="hover:text-primary" href={`/o/${orgSlug}/finance/invoices/${p.invoice.id}`}>{p.invoice.number}</Link> : p.schedule ? p.schedule.title : <span className="text-muted-foreground">Unallocated</span>}</TD>
            <TD className="text-sm">{PAYMENT_METHODS[p.method]}{p.reference && <div className="font-mono text-xs text-muted-foreground">{p.reference}</div>}</TD>
            <TD><PaymentBadge status={p.status} /></TD>
            <TD className="text-right font-medium tabular-nums">{money(p.amount, p.currency)}</TD>
            <TD className="text-xs text-muted-foreground">{p.recordedBy?.name}<div>{fmtDate(p.createdAt)}</div></TD>
            {canManage && (
              <TD>
                <Dropdown>
                  <DropdownTrigger asChild><Button variant="ghost" size="icon" aria-label="Payment actions"><MoreHorizontal /></Button></DropdownTrigger>
                  <DropdownContent>
                    {p.status === "PENDING" && <PaymentStatusAction orgSlug={orgSlug} payment={p} status="CONFIRMED" label="Confirm payment cleared" trigger={<DropdownItem onSelect={(e) => e.preventDefault()}>Mark confirmed</DropdownItem>} />}
                    {p.status === "CONFIRMED" && <PaymentStatusAction orgSlug={orgSlug} payment={p} status="REFUNDED" label="Mark payment refunded" trigger={<DropdownItem onSelect={(e) => e.preventDefault()}>Mark refunded</DropdownItem>} />}
                    {["PENDING", "CONFIRMED"].includes(p.status) && <PaymentStatusAction orgSlug={orgSlug} payment={p} status="CANCELLED" label="Cancel payment record" trigger={<DropdownItem onSelect={(e) => e.preventDefault()} className="text-red-600">Cancel record</DropdownItem>} />}
                    <div className="px-2 py-1.5"><UploadButton orgSlug={orgSlug} target={{ paymentId: p.id }} category="RECEIPT" label="Attach receipt" variant="ghost" /></div>
                  </DropdownContent>
                </Dropdown>
              </TD>
            )}
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export function SchedulesTable({ schedules, orgSlug, canManage, project, milestones, paymentOpts, showProject }) {
  if (!schedules.length) return <Empty>No scheduled client payments.</Empty>;
  return (
    <Table>
      <THead><TR><TH>Title</TH>{showProject && <TH>Project</TH>}<TH>Type</TH><TH>Due</TH><TH>Status</TH><TH className="text-right">Amount</TH><TH className="text-right">Received</TH>{canManage && <TH />}</TR></THead>
      <TBody>
        {schedules.map((s) => (
          <TR key={s.id}>
            <TD className="font-medium">{s.title}</TD>
            {showProject && <TD className="text-sm">{s.project?.name}</TD>}
            <TD className="text-sm">{SCHEDULE_TYPES[s.type]}</TD>
            <TD className="whitespace-nowrap text-sm">{fmtDate(s.dueDate)}</TD>
            <TD><ScheduleBadge status={s.status} /></TD>
            <TD className="text-right tabular-nums">{money(s.amount, s.currency)}</TD>
            <TD className="text-right tabular-nums text-emerald-700">{money(s.paid, s.currency)}</TD>
            {canManage && (
              <TD className="whitespace-nowrap text-right">
                {!["PAID", "CANCELLED", "REFUNDED"].includes(s.status) && paymentOpts && <PaymentDialog orgSlug={orgSlug} opts={paymentOpts} defaults={{ scheduleId: s.id, projectId: s.projectId, currency: s.currency, amount: (Number(s.amount) - s.paid).toFixed(2) }} trigger={<Button size="sm" variant="outline">Record payment</Button>} />}
                {project && !["CANCELLED", "PAID"].includes(s.status) && s.paid === 0 && <ScheduleDialog orgSlug={orgSlug} project={project} milestones={milestones} schedule={s} trigger={<Button size="icon" variant="ghost" aria-label="Edit schedule"><Pencil /></Button>} />}
                {!["CANCELLED", "PAID"].includes(s.status) && <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Cancel schedule"><Ban /></Button>} title="Cancel scheduled payment?" description="It stays on record as cancelled." destructive action={F.cancelScheduleAction} orgSlug={orgSlug} buildInput={() => s.id} success="Schedule cancelled" />}
              </TD>
            )}
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export function ExpensesTable({ expenses, orgSlug, perms, formOpts, showProject = true }) {
  if (!expenses.length) return <Empty>No expenses.</Empty>;
  return (
    <Table>
      <THead><TR><TH>Date</TH><TH>Title</TH>{showProject && <TH>Project</TH>}<TH>Category</TH><TH>Submitted by</TH><TH>Status</TH><TH className="text-right">Amount</TH><TH /></TR></THead>
      <TBody>
        {expenses.map((e) => (
          <TR key={e.id}>
            <TD className="whitespace-nowrap text-sm">{fmtDate(e.date)}</TD>
            <TD><div className="font-medium">{e.title}</div>{e.vendor && <div className="text-xs text-muted-foreground">{e.vendor}</div>}{e._count?.attachments > 0 && <div className="text-xs text-muted-foreground">{e._count.attachments} receipt(s)</div>}</TD>
            {showProject && <TD className="text-sm">{e.project?.name || <span className="text-muted-foreground">Overhead</span>}</TD>}
            <TD className="text-sm">{e.category.name}</TD>
            <TD className="text-xs">{e.submittedBy?.name}<div className="text-muted-foreground">{fmtDate(e.createdAt)}</div></TD>
            <TD><ExpenseBadge status={e.status} />{e.decidedAt && <div className="mt-0.5 text-[11px] text-muted-foreground">{e.approvedBy?.name} · {fmtDate(e.decidedAt)}</div>}{e.decisionNote && <div className="text-[11px] text-muted-foreground">“{e.decisionNote}”</div>}</TD>
            <TD className="text-right font-medium tabular-nums">{money(e.amount, e.currency)}</TD>
            <TD className="whitespace-nowrap text-right">
              {e.status === "PENDING" && perms.approve && e.submittedById !== perms.userId && (
                <>
                  <ExpenseDecision orgSlug={orgSlug} expense={e} decision="APPROVED" trigger={<Button size="icon" variant="ghost" className="text-emerald-700" aria-label="Approve"><Check /></Button>} />
                  <ExpenseDecision orgSlug={orgSlug} expense={e} decision="REJECTED" trigger={<Button size="icon" variant="ghost" className="text-red-700" aria-label="Reject"><X /></Button>} />
                </>
              )}
              {e.status === "PENDING" && perms.approve && e.submittedById === perms.userId && perms.isOwner && (
                <ExpenseDecision orgSlug={orgSlug} expense={e} decision="APPROVED" trigger={<Button size="icon" variant="ghost" className="text-emerald-700" aria-label="Approve"><Check /></Button>} />
              )}
              {e.status === "PENDING" && (e.submittedById === perms.userId || perms.approve) && (
                <>
                  <UploadButton orgSlug={orgSlug} target={{ expenseId: e.id }} category="RECEIPT" label="" variant="ghost" size="icon" />
                  {formOpts && <ExpenseDialog orgSlug={orgSlug} {...formOpts} expense={e} trigger={<Button size="icon" variant="ghost" aria-label="Edit expense"><Pencil /></Button>} />}
                  <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete expense"><Trash2 /></Button>} title="Delete pending expense?" destructive confirmLabel="Delete" action={F.deleteExpenseAction} orgSlug={orgSlug} buildInput={() => e.id} success="Expense deleted" />
                </>
              )}
            </TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
