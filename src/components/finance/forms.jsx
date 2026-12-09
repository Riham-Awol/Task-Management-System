"use client";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import * as F from "@/server/actions/finance";
import * as v from "@/lib/validation";
import { PAYMENT_METHODS, SCHEDULE_TYPES, CURRENCIES } from "@/lib/constants";
import { money } from "@/lib/utils";

const cur = CURRENCIES.map((c) => ({ value: c, label: c }));
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Manual payment recording. Allocation to an invoice/schedule is validated
 * server-side (currency, over-allocation, duplicates) inside a transaction.
 * opts: { clients, projects, invoices:[{value,label,currency,balance,clientId,projectId}], schedules:[...] }
 */
export function PaymentDialog({ trigger, orgSlug, opts, defaults = {} }) {
  return (
    <FormDialog wide trigger={trigger} title="Record payment" description="Record money received from a client. Duplicate references are rejected; allocation is validated against the invoice or schedule balance." orgSlug={orgSlug} schema={v.paymentSchema} action={F.recordPaymentAction} successMessage="Payment recorded"
      fields={[
        { name: "amount", label: "Amount", type: "money", required: true },
        { name: "currency", label: "Currency", type: "select", options: cur, placeholder: false },
        { name: "receivedAt", label: "Date received", type: "date", required: true },
        { name: "method", label: "Method", type: "select", options: Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label })), placeholder: false },
        { name: "reference", label: "Reference / transaction ID", help: "Recommended — used to prevent duplicate entries." },
        { name: "status", label: "Status", type: "select", options: [{ value: "CONFIRMED", label: "Confirmed (cleared)" }, { value: "PENDING", label: "Pending clearance" }], placeholder: false },
        { name: "clientId", label: "Client", type: "select", options: opts.clients, hidden: !!defaults.invoiceId },
        { name: "projectId", label: "Project", type: "select", options: opts.projects, hidden: !!defaults.projectId || !!defaults.invoiceId },
        { name: "invoiceId", label: "Allocate to invoice", type: "select", options: opts.invoices, placeholder: "— Not allocated —", hidden: !!defaults.invoiceId },
        { name: "scheduleId", label: "Scheduled payment", type: "select", options: opts.schedules, placeholder: "— None —" },
        { name: "notes", label: "Notes", type: "textarea", rows: 2 },
      ]}
      defaultValues={{ currency: opts.defaultCurrency, receivedAt: today(), method: "BANK_TRANSFER", status: "CONFIRMED", ...defaults }}
      transform={(d) => ({ ...d, ...Object.fromEntries(Object.entries(defaults).filter(([k]) => ["invoiceId", "projectId", "clientId"].includes(k))) })}
    />
  );
}

export function ScheduleDialog({ trigger, orgSlug, project, milestones = [], schedule }) {
  return (
    <FormDialog trigger={trigger} title={schedule ? "Edit scheduled payment" : "Schedule a client payment"} orgSlug={orgSlug} schema={v.scheduleSchema} action={F.saveScheduleAction} successMessage="Schedule saved"
      fields={[
        { name: "title", label: "Title", required: true, col: 2, placeholder: "e.g. 30% deposit" },
        { name: "type", label: "Type", type: "select", options: Object.entries(SCHEDULE_TYPES).map(([value, label]) => ({ value, label })), placeholder: false },
        { name: "amount", label: "Amount", type: "money", required: true },
        { name: "currency", label: "Currency", type: "select", options: cur, placeholder: false },
        { name: "dueDate", label: "Due date", type: "date", required: true },
        { name: "milestoneId", label: "Milestone", type: "select", options: milestones },
      ]}
      defaultValues={schedule ? { ...schedule, dueDate: schedule.dueDate.slice(0, 10), milestoneId: schedule.milestoneId || "" } : { projectId: project.id, type: "INSTALLMENT", currency: project.currency, dueDate: today() }}
      transform={(d) => ({ ...d, id: schedule?.id, projectId: project.id })}
    />
  );
}

export function ExpenseDialog({ trigger, orgSlug, categories, projects, members, expense, defaults = {}, defaultCurrency }) {
  return (
    <FormDialog wide trigger={trigger} title={expense ? "Edit expense" : "Submit expense"} description="Pending and rejected expenses are never counted as project cost." orgSlug={orgSlug} schema={v.expenseSchema} action={F.saveExpenseAction}
      successMessage={expense ? "Expense updated" : "Expense submitted"}
      fields={[
        { name: "title", label: "Title", required: true, col: 2 },
        { name: "categoryId", label: "Category", type: "select", options: categories, required: true },
        { name: "projectId", label: "Project", type: "select", options: projects, placeholder: "— Company overhead —", hidden: !!defaults.projectId },
        { name: "amount", label: "Amount", type: "money", required: true },
        { name: "currency", label: "Currency", type: "select", options: cur, placeholder: false },
        { name: "date", label: "Date", type: "date", required: true },
        { name: "vendor", label: "Vendor / payee" },
        { name: "paidById", label: "Paid by", type: "select", options: members },
        { name: "description", label: "Description", type: "textarea", rows: 2 },
      ]}
      defaultValues={expense ? { ...expense, amount: expense.amount, date: expense.date.slice(0, 10), projectId: expense.projectId || "", paidById: expense.paidById || "" } : { currency: defaultCurrency, date: today(), ...defaults }}
      transform={(d) => ({ ...d, id: expense?.id, projectId: defaults.projectId || d.projectId })}
    />
  );
}

export function ExpenseDecision({ orgSlug, expense, trigger, decision }) {
  return (
    <ConfirmAction trigger={trigger} title={decision === "APPROVED" ? "Approve expense" : "Reject expense"} description={`${expense.title} — ${money(expense.amount, expense.currency)}`} reason={decision === "APPROVED" ? "optional" : "required"} reasonLabel="Note" destructive={decision !== "APPROVED"}
      action={F.decideExpenseAction} orgSlug={orgSlug} buildInput={(r) => ({ expenseId: expense.id, decision, note: r })} success={decision === "APPROVED" ? "Expense approved" : "Expense rejected"} />
  );
}

export function PaymentStatusAction({ orgSlug, payment, status, trigger, label }) {
  return (
    <ConfirmAction trigger={trigger} title={label} description={`${money(payment.amount, payment.currency)}${payment.reference ? ` · ref ${payment.reference}` : ""}. The change is recorded in the audit trail; the original amount is never altered.`} reason="required" destructive={status !== "CONFIRMED"}
      action={F.changePaymentStatusAction} orgSlug={orgSlug} buildInput={(r) => ({ paymentId: payment.id, status, reason: r })} success="Payment updated" />
  );
}
