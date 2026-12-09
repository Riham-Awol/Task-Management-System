"use client";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea, NativeSelect, Label } from "@/components/ui/input";
import { useAction } from "@/components/app/use-action";
import { invoiceSchema } from "@/lib/validation";
import { saveInvoiceAction } from "@/server/actions/finance";
import { computeInvoiceTotals } from "@/lib/calc/finance";
import { CURRENCIES } from "@/lib/constants";
import { money } from "@/lib/utils";

const blank = { description: "", quantity: "1", unitPrice: "", discountPct: 0, taxPct: 0 };

/** Invoice editor with line items; totals are computed exactly like the server does. */
export function InvoiceForm({ orgSlug, invoice, clients, projects, milestones, defaults = {}, baseCurrency, defaultTerms }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const form = useForm({
    resolver: zodResolver(invoiceSchema, undefined, { raw: true }),
    defaultValues: invoice
      ? { ...invoice, issueDate: invoice.issueDate.slice(0, 10), dueDate: invoice.dueDate.slice(0, 10), projectId: invoice.projectId || "", milestoneId: invoice.milestoneId || "", items: invoice.items.map((i) => ({ description: i.description, quantity: String(i.quantity), unitPrice: String(i.unitPrice), discountPct: Number(i.discountPct), taxPct: Number(i.taxPct) })) }
      : { clientId: "", projectId: "", milestoneId: "", currency: baseCurrency, issueDate: today, dueDate: in30, notes: "", terms: defaultTerms || "", items: [blank], ...defaults },
  });
  const { register, handleSubmit, control, watch, formState: { errors }, setValue } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const items = watch("items");
  const currency = watch("currency");
  const projectId = watch("projectId");
  let totals = { subtotal: "0", discountTotal: "0", taxTotal: "0", total: "0", lines: [] };
  try { totals = computeInvoiceTotals(items.map((i) => ({ ...i, quantity: i.quantity || 0, unitPrice: i.unitPrice || 0, discountPct: Number(i.discountPct) || 0, taxPct: Number(i.taxPct) || 0 }))); } catch { /* incomplete input */ }
  const submit = handleSubmit(async (d) => {
    const res = await run(saveInvoiceAction, orgSlug, { ...d, id: invoice?.id }, { success: invoice ? "Invoice updated" : "Draft invoice created" });
    if (res?.ok) router.push(`/o/${orgSlug}/finance/invoices/${res.data.id}`);
  });
  const err = (n) => n.split(".").reduce((o, k) => o?.[k], errors)?.message;
  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5"><Label>Client *</Label><NativeSelect {...register("clientId")} onChange={(e) => { setValue("clientId", e.target.value); const p = projects.find((x) => x.value === projectId); if (p && p.clientId !== e.target.value) setValue("projectId", ""); }}><option value="">— Select client —</option>{clients.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</NativeSelect>{err("clientId") && <p className="text-xs text-red-600">Select a client</p>}</div>
        <div className="space-y-1.5"><Label>Project</Label><NativeSelect {...register("projectId")} onChange={(e) => { setValue("projectId", e.target.value); const p = projects.find((x) => x.value === e.target.value); if (p) { if (p.clientId) setValue("clientId", p.clientId); setValue("currency", p.currency); } setValue("milestoneId", ""); }}><option value="">— None —</option>{projects.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</NativeSelect></div>
        <div className="space-y-1.5"><Label>Milestone</Label><NativeSelect {...register("milestoneId")}><option value="">— None —</option>{milestones.filter((m) => m.projectId === projectId).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</NativeSelect></div>
        <div className="space-y-1.5"><Label>Currency</Label><NativeSelect {...register("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect></div>
        <div className="space-y-1.5"><Label>Issue date *</Label><Input type="date" {...register("issueDate")} /></div>
        <div className="space-y-1.5"><Label>Due date *</Label><Input type="date" {...register("dueDate")} />{err("dueDate") && <p className="text-xs text-red-600">{err("dueDate")}</p>}</div>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-2 text-left">Description</th><th className="w-20 p-2 text-right">Qty</th><th className="w-32 p-2 text-right">Unit price</th><th className="w-20 p-2 text-right">Disc %</th><th className="w-20 p-2 text-right">Tax %</th><th className="w-32 p-2 text-right">Amount</th><th className="w-10" /></tr></thead>
          <tbody className="divide-y">
            {fields.map((f, i) => (
              <tr key={f.id} className="align-top">
                <td className="p-1.5"><Input {...register(`items.${i}.description`)} placeholder="Design and development of…" aria-invalid={!!err(`items.${i}.description`)} /></td>
                <td className="p-1.5"><Input {...register(`items.${i}.quantity`)} inputMode="decimal" className="text-right" /></td>
                <td className="p-1.5"><Input {...register(`items.${i}.unitPrice`)} inputMode="decimal" className="text-right" placeholder="0.00" aria-invalid={!!err(`items.${i}.unitPrice`)} /></td>
                <td className="p-1.5"><Input {...register(`items.${i}.discountPct`)} type="number" min={0} max={100} step="0.01" className="text-right" /></td>
                <td className="p-1.5"><Input {...register(`items.${i}.taxPct`)} type="number" min={0} max={100} step="0.01" className="text-right" /></td>
                <td className="p-2.5 text-right tabular-nums">{money(totals.lines[i]?.amount || 0, currency)}</td>
                <td className="p-1.5"><Button type="button" size="icon" variant="ghost" disabled={fields.length === 1} onClick={() => remove(i)} aria-label="Remove line"><Trash2 /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-start justify-between gap-4 border-t p-3">
          <Button type="button" size="sm" variant="outline" onClick={() => append(blank)}><Plus /> Add line</Button>
          <dl className="w-64 space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular-nums">{money(totals.subtotal, currency)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Discount</dt><dd className="tabular-nums">−{money(totals.discountTotal, currency)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Tax</dt><dd className="tabular-nums">{money(totals.taxTotal, currency)}</dd></div>
            <div className="flex justify-between border-t pt-1 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(totals.total, currency)}</dd></div>
          </dl>
        </div>
      </div>
      {errors.items?.message && <p className="text-sm text-red-600">{errors.items.message}</p>}
      {Array.isArray(errors.items) && errors.items.some(Boolean) && <p className="text-sm text-red-600">Each line needs a description, a quantity above zero and a valid price.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label>Notes (shown on invoice)</Label><Textarea rows={3} {...register("notes")} /></div>
        <div className="space-y-1.5"><Label>Payment terms</Label><Textarea rows={3} {...register("terms")} placeholder="Bank details, payment instructions…" /></div>
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />}{invoice ? "Save draft" : "Create draft"}</Button>
      </div>
    </form>
  );
}
