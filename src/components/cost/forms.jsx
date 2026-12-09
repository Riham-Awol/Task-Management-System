"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Label, Textarea, Checkbox } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/components/app/use-action";
import * as A from "@/server/actions/cost";
import * as v from "@/lib/cost/validation";
import { categoryOptions, IMPORT_TYPES } from "@/lib/cost/labels";
import { money } from "@/lib/utils";

const today = () => new Date().toISOString().slice(0, 10);
const level = [{ value: "LOW", label: "Low" }, { value: "MEDIUM", label: "Medium" }, { value: "HIGH", label: "High" }];
const iso = (d) => (d ? String(d).slice(0, 10) : "");

export function TransactionDialog({ trigger, orgSlug, opts, tx }) {
  return (
    <FormDialog wide trigger={trigger} title={tx ? "Edit spend" : "Record spend"} description="The original amount and currency are stored as entered; the base-currency value uses your configured exchange rate." orgSlug={orgSlug} schema={v.transactionSchema} action={A.saveTransactionAction} successMessage="Saved"
      fields={[
        { name: "description", label: "Description", required: true, col: 2 },
        { name: "date", label: "Date", type: "date", required: true },
        { name: "category", label: "Category", type: "select", options: categoryOptions, placeholder: false },
        { name: "amount", label: "Amount", type: "money", required: true, help: "Use a negative amount for refunds or credits." },
        { name: "currency", label: "Currency", type: "select", options: opts.currencies, placeholder: false },
        { name: "supplierId", label: "Supplier", type: "select", options: opts.suppliers },
        { name: "departmentId", label: "Department", type: "select", options: opts.departments },
        { name: "branchId", label: "Branch", type: "select", options: opts.branches },
        { name: "projectId", label: "Project", type: "select", options: opts.projects },
        { name: "reference", label: "Reference", help: "Bank or document reference; used to detect duplicates in imports." },
        { name: "isOneTime", label: "One-time purchase", type: "checkbox", help: "Excluded from recurring baselines and anomaly checks." },
      ]}
      defaultValues={tx ? { ...tx, date: iso(tx.date), amount: String(tx.amount), supplierId: tx.supplierId || "", departmentId: tx.departmentId || "", branchId: tx.branchId || "", projectId: tx.projectId || "", reference: tx.reference || "" } : { date: today(), currency: opts.baseCurrency, category: "OTHER", departmentId: opts.departments.length === 1 ? opts.departments[0].value : "" }}
      transform={(d) => ({ ...d, id: tx?.id })}
    />
  );
}

export function SupplierDialog({ trigger, orgSlug, supplier }) {
  return (
    <FormDialog trigger={trigger} title={supplier ? "Edit supplier" : "Add supplier"} orgSlug={orgSlug} schema={v.supplierSchema} action={A.saveSupplierAction} successMessage="Supplier saved"
      fields={[
        { name: "name", label: "Name", required: true, col: 2 },
        { name: "taxId", label: "Tax ID / TIN", help: "Used to spot duplicate supplier records." },
        { name: "category", label: "Main category", type: "select", options: categoryOptions, placeholder: false },
        { name: "email", label: "E-mail", type: "email" },
        { name: "phone", label: "Phone" },
        { name: "paymentTerms", label: "Payment terms", placeholder: "Net 30" },
        { name: "rating", label: "Performance rating (1–5)", type: "number", min: 1, max: 5 },
        { name: "notes", label: "Notes", type: "textarea", rows: 2 },
      ]}
      defaultValues={supplier ? { ...supplier, taxId: supplier.taxId || "", email: supplier.email || "", phone: supplier.phone || "", paymentTerms: supplier.paymentTerms || "", rating: supplier.rating ?? "", notes: supplier.notes || "" } : { category: "OTHER" }}
      transform={(d) => ({ ...d, id: supplier?.id })}
    />
  );
}

export function SubscriptionDialog({ trigger, orgSlug, opts, sub }) {
  return (
    <FormDialog wide trigger={trigger} title={sub ? "Edit subscription" : "Add subscription"} description="Price changes are kept in the subscription's price history." orgSlug={orgSlug} schema={v.subscriptionSchema} action={A.saveSubscriptionAction} successMessage="Subscription saved"
      fields={[
        { name: "name", label: "Product", required: true, placeholder: "Zoom Business" },
        { name: "vendor", label: "Vendor", required: true },
        { name: "cost", label: "Cost per billing cycle", type: "money", required: true },
        { name: "currency", label: "Currency", type: "select", options: opts.currencies, placeholder: false },
        { name: "billingCycle", label: "Billing cycle", type: "select", options: [{ value: "MONTHLY", label: "Monthly" }, { value: "ANNUAL", label: "Annual" }], placeholder: false },
        { name: "seatsPurchased", label: "Seats purchased", type: "number", min: 0 },
        { name: "renewalDate", label: "Renewal date", type: "date" },
        { name: "departmentId", label: "Department", type: "select", options: opts.departments },
        { name: "supplierId", label: "Supplier record", type: "select", options: opts.suppliers, help: "Needed to measure savings from the spend ledger." },
        { name: "functionTag", label: "Function", placeholder: "video-conferencing", help: "Tools with the same function are checked for overlap." },
        { name: "plan", label: "Plan / tier" },
        { name: "ownerEmail", label: "Owner e-mail", type: "email" },
        { name: "autoRenew", label: "Auto-renews", type: "checkbox" },
      ]}
      defaultValues={sub ? { ...sub, cost: String(sub.cost), renewalDate: iso(sub.renewalDate), departmentId: sub.departmentId || "", supplierId: sub.supplierId || "", functionTag: sub.functionTag || "", plan: sub.plan || "", ownerEmail: sub.ownerEmail || "" } : { currency: opts.baseCurrency, billingCycle: "MONTHLY", seatsPurchased: 0, autoRenew: true }}
      transform={(d) => ({ ...d, id: sub?.id })}
    />
  );
}

export function LicenseDialog({ trigger, orgSlug, subscriptionId }) {
  return (
    <FormDialog trigger={trigger} title="Assign license" description="Last-active date is optional. Leave it empty unless you have real usage evidence (an export from the vendor's admin console)." orgSlug={orgSlug} schema={v.licenseSchema} action={A.assignLicenseAction} successMessage="License assigned"
      fields={[{ name: "email", label: "User e-mail", type: "email", required: true, col: 2 }, { name: "name", label: "Name" }, { name: "lastActiveAt", label: "Last active (from vendor data)", type: "date" }]}
      transform={(d) => ({ ...d, subscriptionId })}
    />
  );
}

export function BudgetDialog({ trigger, orgSlug, opts, budget }) {
  return (
    <FormDialog trigger={trigger} title={budget ? "Edit budget" : "New budget"} description={`Amounts are in ${opts.baseCurrency}. Actuals come from the spend ledger.`} orgSlug={orgSlug} schema={v.budgetSchema} action={A.saveBudgetAction} successMessage="Budget saved"
      fields={[
        { name: "name", label: "Name", required: true, col: 2 },
        { name: "amount", label: `Amount (${opts.baseCurrency})`, type: "money", required: true },
        { name: "category", label: "Category", type: "select", options: categoryOptions, placeholder: "— All categories —" },
        { name: "periodStart", label: "From", type: "date", required: true },
        { name: "periodEnd", label: "To", type: "date", required: true },
        { name: "departmentId", label: "Department", type: "select", options: opts.departments, placeholder: "— Whole organization —" },
        { name: "branchId", label: "Branch", type: "select", options: opts.branches, placeholder: "— All branches —" },
      ]}
      defaultValues={budget ? { ...budget, amount: String(budget.amount), periodStart: iso(budget.periodStart), periodEnd: iso(budget.periodEnd), category: budget.category || "", departmentId: budget.departmentId || "", branchId: budget.branchId || "" } : {}}
      transform={(d) => ({ ...d, id: budget?.id })}
    />
  );
}

export function EmployeeDialog({ trigger, orgSlug, opts, emp }) {
  return (
    <FormDialog trigger={trigger} title={emp ? "Edit person" : "Add person"} description="Used only to match licenses and cost centers. No monitoring or performance data is stored." orgSlug={orgSlug} schema={v.employeeSchema} action={A.saveEmployeeAction} successMessage="Saved"
      fields={[
        { name: "name", label: "Name", required: true },
        { name: "email", label: "Work e-mail", type: "email", required: true },
        { name: "departmentId", label: "Department", type: "select", options: opts.departments },
        { name: "branchId", label: "Branch", type: "select", options: opts.branches },
        { name: "employmentType", label: "Type", type: "select", options: [{ value: "EMPLOYEE", label: "Employee" }, { value: "CONTRACTOR", label: "Contractor" }], placeholder: false },
        { name: "status", label: "Status", type: "select", options: [{ value: "ACTIVE", label: "Active" }, { value: "TERMINATED", label: "Left the organization" }], placeholder: false },
        { name: "terminatedAt", label: "Leaving date", type: "date", hidden: (vals) => vals.status !== "TERMINATED" },
      ]}
      defaultValues={emp ? { ...emp, terminatedAt: iso(emp.terminatedAt), departmentId: emp.departmentId || "", branchId: emp.branchId || "" } : { employmentType: "EMPLOYEE", status: "ACTIVE" }}
      transform={(d) => ({ ...d, id: emp?.id })}
    />
  );
}

export function BranchDialog({ trigger, orgSlug, branch }) {
  return (
    <FormDialog trigger={trigger} title={branch ? "Edit branch" : "Add branch"} orgSlug={orgSlug} schema={v.branchSchema} action={A.saveBranchAction} successMessage="Branch saved"
      fields={[{ name: "name", label: "Name", required: true }, { name: "code", label: "Code" }, { name: "city", label: "City" }, { name: "country", label: "Country" }, { name: "areaSqm", label: "Floor area (m²)", type: "money", help: "Used to compare utility cost per m² between branches." }]}
      defaultValues={branch ? { ...branch, areaSqm: branch.areaSqm ? String(branch.areaSqm) : "", code: branch.code || "", city: branch.city || "", country: branch.country || "" } : {}}
      transform={(d) => ({ ...d, id: branch?.id })}
    />
  );
}

export function OpportunityDialog({ trigger, orgSlug, opts, opp, targets }) {
  return (
    <FormDialog wide trigger={trigger} title={opp ? `Edit opportunity #${opp.number}` : "New savings opportunity"} description="All amounts here are ESTIMATES. Only an approved verification turns them into realized savings." orgSlug={orgSlug} schema={v.opportunitySchema} action={A.saveOpportunityAction} successMessage="Opportunity saved"
      fields={[
        { name: "title", label: "Title", required: true, col: 2 },
        { name: "description", label: "Description", type: "textarea", rows: 3, required: true },
        { name: "category", label: "Category", type: "select", options: categoryOptions, placeholder: false },
        { name: "departmentId", label: "Department", type: "select", options: opts.departments },
        { name: "currentMonthlyCost", label: `Current monthly cost (${opts.baseCurrency})`, type: "money" },
        { name: "estimatedMonthlySavings", label: "Estimated monthly savings", type: "money" },
        { name: "estimatedOneTimeSavings", label: "Estimated one-time savings", type: "money" },
        { name: "estimatedImplementationCost", label: "Estimated implementation cost", type: "money" },
        { name: "confidence", label: "Confidence (0–100)", type: "number", min: 0, max: 100 },
        { name: "ownerId", label: "Responsible owner", type: "select", options: opts.members },
        { name: "risk", label: "Risk", type: "select", options: level, placeholder: false },
        { name: "difficulty", label: "Difficulty", type: "select", options: level, placeholder: false },
        { name: "targetType", label: "Measured cost", type: "select", options: [{ value: "Supplier", label: "Supplier spend" }, { value: "Subscription", label: "Subscription spend" }, { value: "Category", label: "Category spend (in department)" }], placeholder: "— Not measurable from the ledger —" },
        { name: "tSupplier", label: "Supplier", type: "select", options: targets.Supplier, hidden: (vals) => vals.targetType !== "Supplier" },
        { name: "tSubscription", label: "Subscription", type: "select", options: targets.Subscription, hidden: (vals) => vals.targetType !== "Subscription" },
        { name: "tCategory", label: "Category", type: "select", options: categoryOptions, hidden: (vals) => vals.targetType !== "Category" },
        { name: "reviewDate", label: "Review date", type: "date" },
        { name: "recommendedAction", label: "Recommended action", type: "textarea", rows: 2, required: true },
        { name: "evidence", label: "Evidence", type: "textarea", rows: 2 },
      ]}
      defaultValues={opp ? { ...opp, departmentId: opp.departmentId || "", ownerId: opp.ownerId || "", targetType: opp.targetType || "", [`t${opp.targetType}`]: opp.targetId || "", reviewDate: iso(opp.reviewDate), evidence: opp.evidence || "", currentMonthlyCost: String(opp.currentMonthlyCost), estimatedMonthlySavings: String(opp.estimatedMonthlySavings), estimatedOneTimeSavings: String(opp.estimatedOneTimeSavings), estimatedImplementationCost: String(opp.estimatedImplementationCost) } : { category: "OTHER", confidence: 50, risk: "LOW", difficulty: "LOW", currentMonthlyCost: "0", estimatedMonthlySavings: "0", estimatedOneTimeSavings: "0", estimatedImplementationCost: "0" }}
      transform={({ tSupplier, tSubscription, tCategory, ...d }) => ({ ...d, id: opp?.id, targetId: { Supplier: tSupplier, Subscription: tSubscription, Category: tCategory }[d.targetType] || null })}
    />
  );
}

export function ConvertFindingDialog({ trigger, orgSlug, finding, members }) {
  return (
    <FormDialog trigger={trigger} title="Create savings opportunity" description={`From: ${finding.title}. The finding's impact becomes the opportunity's estimate.`} orgSlug={orgSlug} schema={v.convertFindingSchema} action={A.convertFindingAction} successMessage="Opportunity created"
      fields={[{ name: "ownerId", label: "Responsible owner", type: "select", options: members, col: 2 }]}
      transform={(d) => ({ ...d, findingId: finding.id })}
    />
  );
}

export function Decision({ orgSlug, action, id, decision, label, description, required, trigger, success }) {
  return (
    <ConfirmAction trigger={trigger} title={label} description={description} reason={required ? "required" : "optional"} reasonLabel="Note" destructive={decision === "REJECTED"}
      action={action} orgSlug={orgSlug} input={{ id, decision }} reasonField="note" success={success || "Saved"} />
  );
}

// ───────── line-item editors ─────────
function useLines(initial) {
  const [lines, setLines] = useState(initial);
  const set = (i, k, val) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: val } : l)));
  return { lines, setLines, set, add: (l) => setLines((ls) => [...ls, l]), remove: (i) => setLines((ls) => ls.filter((_, j) => j !== i)) };
}

export function PurchaseOrderForm({ orgSlug, opts, po }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [head, setHead] = useState({ supplierId: po?.supplierId || "", departmentId: po?.departmentId || (opts.departments.length === 1 ? opts.departments[0].value : ""), projectId: po?.projectId || "", orderDate: iso(po?.orderDate) || today(), currency: po?.currency || opts.baseCurrency, notes: po?.notes || "" });
  const L = useLines(po?.items?.map((i) => ({ description: i.description, quantity: String(Number(i.quantity)), unitPrice: String(i.unitPrice) })) || [{ description: "", quantity: "1", unitPrice: "" }]);
  const total = L.lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0);
  const save = async () => {
    const res = await run(A.savePurchaseOrderAction, orgSlug, { ...head, id: po?.id, items: L.lines }, { success: "Purchase order saved", refresh: false });
    if (res?.ok) router.push(`/o/${orgSlug}/cost/procurement/${res.data.id}`);
  };
  return (
    <div className="space-y-4 rounded-lg border bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Sel label="Supplier *" value={head.supplierId} onChange={(x) => setHead({ ...head, supplierId: x })} options={opts.suppliers} />
        <Sel label="Department" value={head.departmentId} onChange={(x) => setHead({ ...head, departmentId: x })} options={opts.departments} />
        <Sel label="Project" value={head.projectId} onChange={(x) => setHead({ ...head, projectId: x })} options={opts.projects} />
        <div className="space-y-1.5"><Label>Order date *</Label><Input type="date" value={head.orderDate} onChange={(e) => setHead({ ...head, orderDate: e.target.value })} /></div>
        <Sel label="Currency" value={head.currency} onChange={(x) => setHead({ ...head, currency: x })} options={opts.currencies} noEmpty />
      </div>
      <LineTable lines={L} cols={[["description", "Item", "w-full"], ["quantity", "Qty", "w-24"], ["unitPrice", "Unit price", "w-32"]]} />
      <Button variant="outline" size="sm" onClick={() => L.add({ description: "", quantity: "1", unitPrice: "" })}><Plus /> Add item</Button>
      <div className="space-y-1.5"><Label>Notes</Label><Textarea rows={2} value={head.notes} onChange={(e) => setHead({ ...head, notes: e.target.value })} /></div>
      <div className="flex items-center justify-between border-t pt-4">
        <span className="text-sm">Total <strong className="tabular-nums">{money(total, head.currency)}</strong></span>
        <Button onClick={save} disabled={pending}>{pending && <Loader2 className="animate-spin" />}Save draft</Button>
      </div>
    </div>
  );
}

const poLines = (p) => p.items.map((i) => ({ description: i.description, purchaseOrderItemId: i.id, quantity: String(Number(i.quantity)), unitPrice: String(i.unitPrice), taxPct: "0" }));

export function SupplierInvoiceForm({ orgSlug, opts, purchaseOrders, initialPoId }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const initPo = purchaseOrders.find((p) => p.id === initialPoId);
  const [head, setHead] = useState({ supplierId: initPo?.supplierId || "", purchaseOrderId: initPo?.id || "", departmentId: initPo?.departmentId || (opts.departments.length === 1 ? opts.departments[0].value : ""), invoiceNumber: "", invoiceDate: today(), dueDate: "", currency: initPo?.currency || opts.baseCurrency, subtotal: "", taxTotal: "", total: "", allowDuplicate: false });
  const L = useLines(initPo ? poLines(initPo) : [{ description: "", purchaseOrderItemId: "", quantity: "1", unitPrice: "", taxPct: "0" }]);
  const po = purchaseOrders.find((p) => p.id === head.purchaseOrderId);
  const pickPo = (id) => {
    const p = purchaseOrders.find((x) => x.id === id);
    setHead({ ...head, purchaseOrderId: id, supplierId: p ? p.supplierId : head.supplierId, currency: p ? p.currency : head.currency });
    if (p) L.setLines(poLines(p));
  };
  const computed = L.lines.reduce((s, l) => { const net = (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0); return { sub: s.sub + net, tax: s.tax + (net * (Number(l.taxPct) || 0)) / 100 }; }, { sub: 0, tax: 0 });
  const save = async () => {
    const input = { ...head, items: L.lines.map((l) => ({ ...l, purchaseOrderItemId: l.purchaseOrderItemId || null })), subtotal: head.subtotal || undefined, taxTotal: head.taxTotal || undefined, total: head.total || undefined };
    const res = await run(A.saveSupplierInvoiceAction, orgSlug, input, { refresh: false });
    if (res?.ok) {
      toast[res.data.status === "MATCHED" ? "success" : "warning"](res.data.status === "MATCHED" ? "Invoice matches the PO and receipts" : "Invoice recorded — issues found, see the match report");
      router.push(`/o/${orgSlug}/cost/invoices/${res.data.id}`);
    }
  };
  return (
    <div className="space-y-4 rounded-lg border bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Sel label="Purchase order" value={head.purchaseOrderId} onChange={pickPo} options={purchaseOrders.map((p) => ({ value: p.id, label: `${p.number} · ${p.supplier.name}` }))} empty="— No PO —" />
        <Sel label="Supplier *" value={head.supplierId} onChange={(x) => setHead({ ...head, supplierId: x })} options={opts.suppliers} disabled={!!po} />
        <Sel label="Department" value={head.departmentId} onChange={(x) => setHead({ ...head, departmentId: x })} options={opts.departments} />
        <div className="space-y-1.5"><Label>Invoice number *</Label><Input value={head.invoiceNumber} onChange={(e) => setHead({ ...head, invoiceNumber: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Invoice date *</Label><Input type="date" value={head.invoiceDate} onChange={(e) => setHead({ ...head, invoiceDate: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Due date</Label><Input type="date" value={head.dueDate} onChange={(e) => setHead({ ...head, dueDate: e.target.value })} /></div>
        <Sel label="Currency" value={head.currency} onChange={(x) => setHead({ ...head, currency: x })} options={opts.currencies} noEmpty />
      </div>
      <LineTable lines={L} cols={[["description", "Item", "w-full"], ["quantity", "Qty", "w-20"], ["unitPrice", "Unit price", "w-28"], ["taxPct", "Tax %", "w-20"]]} poItems={po?.items} />
      <Button variant="outline" size="sm" onClick={() => L.add({ description: "", purchaseOrderItemId: "", quantity: "1", unitPrice: "", taxPct: "0" })}><Plus /> Add line</Button>
      <div className="rounded-md bg-slate-50 p-3 text-sm">
        <p className="mb-2 text-muted-foreground">Enter the totals exactly as printed on the supplier's invoice. Differences from the computed figures ({money(computed.sub, head.currency)} + tax {money(computed.tax, head.currency)}) are reported for review, not corrected.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {[["subtotal", "Subtotal"], ["taxTotal", "Tax"], ["total", "Total"]].map(([k, lbl]) => <div key={k} className="space-y-1"><Label>{lbl} (as printed)</Label><Input inputMode="decimal" placeholder="computed" value={head[k]} onChange={(e) => setHead({ ...head, [k]: e.target.value })} /></div>)}
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={head.allowDuplicate} onChange={(e) => setHead({ ...head, allowDuplicate: e.target.checked })} /> Record anyway if this invoice number already exists for the supplier</label>
      <div className="flex justify-end border-t pt-4"><Button onClick={save} disabled={pending}>{pending && <Loader2 className="animate-spin" />}Record and match</Button></div>
    </div>
  );
}

function LineTable({ lines: L, cols, poItems }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-muted-foreground">{poItems && <th className="pb-1 pr-2">PO line</th>}{cols.map(([, lbl, w]) => <th key={lbl} className={`pb-1 pr-2 ${w}`}>{lbl}</th>)}<th /></tr></thead>
        <tbody>
          {L.lines.map((l, i) => (
            <tr key={i}>
              {poItems && (
                <td className="py-1 pr-2"><NativeSelect value={l.purchaseOrderItemId} onChange={(e) => L.set(i, "purchaseOrderItemId", e.target.value)} className="w-40"><option value="">— not on PO —</option>{poItems.map((p) => <option key={p.id} value={p.id}>{p.description}</option>)}</NativeSelect></td>
              )}
              {cols.map(([k, lbl]) => <td key={k} className="py-1 pr-2"><Input aria-label={`${lbl} ${i + 1}`} value={l[k]} onChange={(e) => L.set(i, k, e.target.value)} inputMode={k === "description" ? undefined : "decimal"} /></td>)}
              <td><Button variant="ghost" size="icon" aria-label="Remove line" disabled={L.lines.length === 1} onClick={() => L.remove(i)}><Trash2 /></Button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Sel({ label, value, onChange, options, noEmpty, empty = "— Select —", disabled }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label={label.replace(" *", "")}>
        {!noEmpty && <option value="">{empty}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </NativeSelect>
    </div>
  );
}

export function ReceiptDialog({ orgSlug, po, trigger }) {
  const [open, setOpen] = useState(false);
  const { run, pending } = useAction();
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(() => Object.fromEntries(po.items.map((i) => [i.id, String(Math.max(0, i.remaining))])));
  const save = async () => {
    const res = await run(A.recordReceiptAction, orgSlug, { purchaseOrderId: po.id, receivedAt: date, note, items: po.items.map((i) => ({ purchaseOrderItemId: i.id, quantityReceived: qty[i.id] || "0" })) }, { success: "Receipt recorded" });
    if (res?.ok) setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title="Record goods / service receipt" description="Enter what was actually delivered. Quantities cannot exceed what was ordered.">
        <div className="space-y-3">
          {po.items.map((i) => (
            <div key={i.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{i.description} <span className="text-muted-foreground">(ordered {i.quantity}, open {i.remaining})</span></span>
              <Input className="w-24" inputMode="decimal" aria-label={`Received ${i.description}`} value={qty[i.id]} onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })} />
            </div>
          ))}
          <div className="space-y-1.5"><Label>Received on</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Note</Label><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="flex justify-end"><Button onClick={save} disabled={pending}>{pending && <Loader2 className="animate-spin" />}Save receipt</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PaidDialog({ orgSlug, invoice, trigger }) {
  return (
    <FormDialog trigger={trigger} title={`Mark ${invoice.invoiceNumber} as paid`} description="Records the payment in the spend ledger in its original currency." orgSlug={orgSlug} schema={v.paidSchema} action={A.markSupplierInvoicePaidAction} successMessage="Marked as paid"
      fields={[{ name: "paidAt", label: "Payment date", type: "date", required: true }, { name: "category", label: "Ledger category", type: "select", options: categoryOptions, placeholder: "— Supplier's default —" }]}
      defaultValues={{ paidAt: today() }} transform={(d) => ({ ...d, id: invoice.id })}
    />
  );
}

export function ImportUpload({ orgSlug }) {
  const router = useRouter();
  const [type, setType] = useState("TRANSACTIONS");
  const [file, setFile] = useState(null);
  const [pending, setPending] = useState(false);
  const submit = async () => {
    if (!file) return toast.error("Choose a file.");
    setPending(true);
    const fd = new FormData();
    fd.set("type", type);
    fd.set("file", file);
    try {
      const res = await A.previewImportAction(orgSlug, fd);
      if (res?.ok) router.push(`/o/${orgSlug}/cost/imports/${res.data.id}`);
      else toast.error(res?.error || "Upload failed.");
    } finally {
      setPending(false);
    }
  };
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-white p-4">
      <div className="space-y-1.5"><Label htmlFor="imp-type">Data type</Label><NativeSelect id="imp-type" value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(IMPORT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</NativeSelect></div>
      <div className="space-y-1.5"><Label htmlFor="imp-file">CSV or Excel (.xlsx), max 5 MB</Label><Input id="imp-file" type="file" accept=".csv,.xlsx,text/csv" onChange={(e) => setFile(e.target.files?.[0] || null)} /></div>
      <Button onClick={submit} disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Upload />}Validate &amp; preview</Button>
      <a className="text-sm text-primary underline-offset-2 hover:underline" href={`/api/v1/cost/templates/${type}?org=${orgSlug}`}>Download template</a>
    </div>
  );
}

export function VerificationForm({ orgSlug, opp, currency }) {
  const { run, pending } = useAction();
  const measurable = !!opp.targetType;
  const [f, setF] = useState({ method: measurable ? "SPEND_COMPARISON" : "MANUAL_EVIDENCE", baselineStart: "", baselineEnd: "", verifyStart: "", verifyEnd: "", baselineMonthly: "", actualMonthly: "", volumeFactor: "1", oneTimeSavings: "0", implementationCost: String(opp.estimatedImplementationCost || 0), evidence: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = () => run(A.submitVerificationAction, orgSlug, { ...f, opportunityId: opp.id, baselineMonthly: f.baselineMonthly || undefined, actualMonthly: f.actualMonthly || undefined }, { success: "Submitted for independent verification" });
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-1.5">
        <Label>Method</Label>
        <NativeSelect value={f.method} onChange={set("method")} aria-label="Method">
          <option value="SPEND_COMPARISON" disabled={!measurable}>Measure from the spend ledger{measurable ? "" : " (set a measured cost first)"}</option>
          <option value="MANUAL_EVIDENCE">Enter figures with documentary evidence</option>
        </NativeSelect>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label>Baseline from</Label><Input type="date" value={f.baselineStart} onChange={set("baselineStart")} /></div>
        <div className="space-y-1"><Label>Baseline to</Label><Input type="date" value={f.baselineEnd} onChange={set("baselineEnd")} /></div>
        <div className="space-y-1"><Label>After change from</Label><Input type="date" value={f.verifyStart} onChange={set("verifyStart")} /></div>
        <div className="space-y-1"><Label>After change to</Label><Input type="date" value={f.verifyEnd} onChange={set("verifyEnd")} /></div>
        {f.method === "MANUAL_EVIDENCE" && <>
          <div className="space-y-1"><Label>Baseline monthly cost ({currency})</Label><Input inputMode="decimal" value={f.baselineMonthly} onChange={set("baselineMonthly")} /></div>
          <div className="space-y-1"><Label>Actual monthly cost ({currency})</Label><Input inputMode="decimal" value={f.actualMonthly} onChange={set("actualMonthly")} /></div>
        </>}
        <div className="space-y-1"><Label>Volume factor</Label><Input inputMode="decimal" value={f.volumeFactor} onChange={set("volumeFactor")} /><p className="text-xs text-muted-foreground">1 = same volume. 1.2 = 20% more usage now, so the baseline is scaled up.</p></div>
        <div className="space-y-1"><Label>One-time savings ({currency})</Label><Input inputMode="decimal" value={f.oneTimeSavings} onChange={set("oneTimeSavings")} /></div>
        <div className="space-y-1"><Label>Implementation cost ({currency})</Label><Input inputMode="decimal" value={f.implementationCost} onChange={set("implementationCost")} /></div>
      </div>
      <div className="space-y-1"><Label>Evidence</Label><Textarea rows={3} value={f.evidence} onChange={set("evidence")} placeholder="Which invoices, contracts or statements prove the reduction?" /></div>
      <p className="text-xs text-muted-foreground">Net savings = (baseline × volume factor − actual) × months + one-time savings − implementation cost. A different person with verification rights must approve it.</p>
      <Button onClick={submit} disabled={pending}>{pending && <Loader2 className="animate-spin" />}Submit verification</Button>
    </div>
  );
}

export function CommitImport({ orgSlug, id, duplicates }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [incl, setIncl] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {duplicates > 0 && <label className="flex items-center gap-2 text-sm"><Checkbox checked={incl} onChange={(e) => setIncl(e.target.checked)} /> Also import {duplicates} possible duplicate(s)</label>}
      <Button disabled={pending} onClick={async () => { const r = await run(A.commitImportAction, orgSlug, { id, includeDuplicates: incl }, { success: "Import committed" }); if (r?.ok && r.data.warnings?.length) toast.message(r.data.warnings.slice(0, 3).join(" ")); router.refresh(); }}>{pending && <Loader2 className="animate-spin" />}Import valid rows</Button>
    </div>
  );
}
