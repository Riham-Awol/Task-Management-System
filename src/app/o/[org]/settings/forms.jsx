"use client";
import { useState } from "react";
import { Plus, Trash2, Pencil, Star, Copy, Check, Ban, Power } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { EntityForm, FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction, ActionButton } from "@/components/app/confirm";
import * as O from "@/server/actions/org";
import * as v from "@/lib/validation";
import { CURRENCIES, PROJECT_TYPES } from "@/lib/constants";
import { PERMISSIONS, PERMISSION_GROUPS } from "@/lib/permissions";

export function OrgSettingsForm({ orgSlug, org }) {
  return (
    <EntityForm orgSlug={orgSlug} schema={v.orgSettingsSchema} action={O.updateOrgSettingsAction} successMessage="Settings saved" defaultValues={org}
      fields={[
        { name: "name", label: "Organization name", required: true, col: 2 },
        { name: "email", label: "Billing email" }, { name: "phone", label: "Phone" },
        { name: "website", label: "Website" }, { name: "taxId", label: "Tax ID / TIN" },
        { name: "address", label: "Address", type: "textarea", rows: 2 },
        { name: "baseCurrency", label: "Base (reporting) currency", type: "select", options: CURRENCIES.map((c) => ({ value: c, label: c })), placeholder: false, help: "Consolidated reports convert into this currency using your exchange rates." },
        { name: "invoicePrefix", label: "Invoice number prefix", required: true },
        { name: "primaryColor", label: "Brand color", type: "color" },
        { name: "logoUrl", label: "Logo URL (https)", placeholder: "https://…/logo.png" },
      ]} />
  );
}

export function WorkflowForm({ orgSlug, settings }) {
  return (
    <EntityForm orgSlug={orgSlug} schema={v.workflowSettingsSchema} action={O.updateWorkflowSettingsAction} successMessage="Workflow settings saved" defaultValues={{ ...settings, budgetThresholds: (settings.budgetThresholds || []).join(", ") }}
      fields={[
        { name: "budgetThresholds", label: "Budget alert thresholds (%)", help: "Comma separated, e.g. 50, 75, 90, 100 (100 = overrun)", col: 2 },
        { name: "deadlineWarningDays", label: "Deadline warning window (days)", type: "number", help: "For the near-deadline / low-remaining-budget alert" },
        { name: "lowRemainingBudgetPct", label: "Low remaining budget (%)", type: "number" },
        { name: "dueSoonDays", label: "Upcoming task deadline reminder (days before)", type: "number" },
        { name: "inactivityDays", label: "Inactive project after (days)", type: "number" },
        { name: "healthAtRiskOverduePct", label: "At Risk when overdue tasks ≥ (%)", type: "number" },
        { name: "healthDelayedOverduePct", label: "Delayed when overdue tasks ≥ (%)", type: "number" },
        { name: "expenseAutoApproveBelow", label: "Auto-approve expenses below (0 = never)", type: "number", help: "Amount in the expense's own currency" },
        { name: "notifyManagerOnOverdue", label: "Notify project managers about overdue tasks", type: "checkbox" },
        { name: "requireTaskReview", label: "Require manager review before tasks count as done", type: "checkbox" },
        { name: "requireClientMilestoneApproval", label: "Require client approval for all milestones by default", type: "checkbox" },
        { name: "requireMfa", label: "Require two-factor authentication for every member", type: "checkbox", help: "Members without it are sent to Account to set it up before they can continue. Turn it on for yourself first." },
      ]} />
  );
}

export function InviteDialog({ orgSlug, roles, clients, defaultClientId }) {
  const [link, setLink] = useState(null);
  return (
    <>
      <FormDialog trigger={<Button size="sm"><Plus /> Invite member</Button>} title="Invite a member" description="An invitation link valid for 7 days is created (and emailed if email is configured)." orgSlug={orgSlug} schema={v.inviteSchema} action={O.inviteMemberAction} successMessage="Invitation created"
        fields={[{ name: "email", label: "Email", type: "email", required: true, col: 2 }, { name: "roleId", label: "Role", type: "select", options: roles.map((r) => ({ value: r.id, label: r.name })), required: true }, { name: "clientId", label: "Client account (client portal role only)", type: "select", options: clients, hidden: (vals) => !roles.find((r) => r.id === vals.roleId)?.isClient }]}
        defaultValues={{ roleId: defaultClientId ? roles.find((r) => r.isClient)?.id : roles.find((r) => r.key === "DEVELOPER")?.id, clientId: defaultClientId || "" }}
        onSuccess={(data) => setLink(data.link)} />
      {link && (
        <div className="mt-3 flex items-center gap-2 rounded-md border bg-emerald-50 p-2 text-xs">
          <code className="flex-1 break-all">{link}</code>
          <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(link); toast.success("Link copied"); }}><Copy /> Copy</Button>
        </div>
      )}
    </>
  );
}

export function MemberRowActions({ orgSlug, m, roles, departments, clients, isSelf }) {
  return (
    <span className="inline-flex">
      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Edit member"><Pencil /></Button>} title={`Edit ${m.user.name}`} orgSlug={orgSlug} schema={v.memberUpdateSchema} action={O.updateMemberAction} successMessage="Member updated"
        fields={[{ name: "roleId", label: "Role", type: "select", options: roles.map((r) => ({ value: r.id, label: r.name })), placeholder: false }, { name: "departmentId", label: "Department", type: "select", options: departments }, { name: "clientId", label: "Client account", type: "select", options: clients, hidden: (vals) => !roles.find((r) => r.id === vals.roleId)?.isClient }, { name: "jobTitle", label: "Job title" }, { name: "weeklyCapacityHours", label: "Weekly capacity (hours)", type: "number", min: 0, max: 168 }, { name: "status", label: "Status", type: "select", options: [{ value: "ACTIVE", label: "Active" }, { value: "SUSPENDED", label: "Suspended" }], placeholder: false }]}
        defaultValues={{ membershipId: m.id, roleId: m.roleId, departmentId: m.departmentId || "", clientId: m.clientId || "", jobTitle: m.jobTitle || "", weeklyCapacityHours: m.weeklyCapacityHours, status: m.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE" }}
        transform={(d) => ({ ...d, membershipId: m.id })} />
      {!isSelf && <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Remove member"><Trash2 /></Button>} title={`Remove ${m.user.name}?`} description="They lose access immediately. Their work history, comments and audit entries are kept." destructive confirmLabel="Remove" action={O.removeMemberAction} orgSlug={orgSlug} buildInput={() => m.id} success="Member removed" />}
    </span>
  );
}

export function RevokeInvite({ orgSlug, id }) {
  return <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Revoke invitation"><Ban /></Button>} title="Revoke invitation?" destructive confirmLabel="Revoke" action={O.revokeInvitationAction} orgSlug={orgSlug} buildInput={() => id} success="Invitation revoked" />;
}

export function RoleEditor({ orgSlug, role, trigger }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(role?.name || "");
  const [description, setDescription] = useState(role?.description || "");
  const [perms, setPerms] = useState(new Set(role?.permissions || []));
  const [busy, setBusy] = useState(false);
  const toggle = (k) => setPerms((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const save = async () => {
    setBusy(true);
    const res = await O.saveRoleAction(orgSlug, { id: role?.id, name, description, permissions: [...perms] });
    setBusy(false);
    if (res.ok) { toast.success("Role saved"); setOpen(false); window.location.reload(); } else toast.error(res.error);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent wide title={role ? `Edit role: ${role.name}` : "New custom role"} description="Permissions are enforced on the server for every action and query.">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm"><span className="font-medium">Name</span><input className="h-9 w-full rounded-md border px-3" value={name} onChange={(e) => setName(e.target.value)} disabled={role?.isSystem} /></label>
            <label className="space-y-1 text-sm"><span className="font-medium">Description</span><input className="h-9 w-full rounded-md border px-3" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          </div>
          <div className="grid max-h-[50vh] gap-4 overflow-y-auto sm:grid-cols-2">
            {PERMISSION_GROUPS.map((g) => (
              <div key={g.label}>
                <div className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{g.label}</div>
                {g.keys.map((k) => <label key={k} className="flex items-start gap-2 py-0.5 text-sm"><Checkbox checked={perms.has(k)} onChange={() => toggle(k)} className="mt-0.5" /><span>{PERMISSIONS[k]}<span className="block font-mono text-[10px] text-muted-foreground">{k}</span></span></label>)}
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 border-t pt-3"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save} disabled={busy || !name.trim()}><Check /> Save role</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteRole({ orgSlug, id }) {
  return <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete role"><Trash2 /></Button>} title="Delete role?" description="Roles still assigned to members cannot be deleted." destructive confirmLabel="Delete" action={O.deleteRoleAction} orgSlug={orgSlug} buildInput={() => id} success="Role deleted" />;
}

/** Generic simple-list editor (departments, categories). */
export function SimpleItem({ orgSlug, kind, item }) {
  const cfg = {
    department: { save: O.saveDepartmentAction, del: O.deleteDepartmentAction, schema: v.departmentSchema, label: "department" },
    category: { save: O.saveExpenseCategoryAction, schema: v.expenseCategorySchema, toggle: O.toggleExpenseCategoryAction, label: "category" },
  }[kind];
  if (!item) return <FormDialog trigger={<Button size="sm" variant="outline"><Plus /> Add {cfg.label}</Button>} title={`New ${cfg.label}`} orgSlug={orgSlug} schema={cfg.schema} action={cfg.save} successMessage="Saved" fields={[{ name: "name", label: "Name", required: true, col: 2 }]} defaultValues={{}} />;
  return (
    <span className="inline-flex">
      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Rename"><Pencil /></Button>} title={`Rename ${cfg.label}`} orgSlug={orgSlug} schema={cfg.schema} action={cfg.save} successMessage="Saved" fields={[{ name: "name", label: "Name", required: true, col: 2 }]} defaultValues={{ name: item.name }} transform={(d) => ({ ...d, id: item.id })} />
      {cfg.del && <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete"><Trash2 /></Button>} title={`Delete ${cfg.label}?`} destructive confirmLabel="Delete" action={cfg.del} orgSlug={orgSlug} buildInput={() => item.id} success="Deleted" />}
      {cfg.toggle && <ActionButton size="icon" variant="ghost" action={cfg.toggle} orgSlug={orgSlug} input={item.id} success={item.archived ? "Category enabled" : "Category archived"} aria-label="Toggle"><Power /></ActionButton>}
    </span>
  );
}

const CATS = [["TODO", "To do"], ["IN_PROGRESS", "In progress"], ["REVIEW", "Review"], ["DONE", "Done"], ["CANCELLED", "Cancelled"]].map(([value, label]) => ({ value, label }));

export function StatusEditor({ orgSlug, status }) {
  const f = [{ name: "name", label: "Name", required: true }, { name: "color", label: "Color", type: "color" }, { name: "category", label: "Behaves as", type: "select", options: CATS, placeholder: false, help: "Done/Cancelled statuses close tasks; Review is used for the approval flow." }, { name: "order", label: "Board order", type: "number", min: 0, max: 100 }];
  if (!status) return <FormDialog trigger={<Button size="sm" variant="outline"><Plus /> Add status</Button>} title="New task status" orgSlug={orgSlug} schema={v.taskStatusSchema} action={O.saveTaskStatusAction} successMessage="Status saved" fields={f} defaultValues={{ color: "#6366f1", category: "IN_PROGRESS", order: 50 }} />;
  return (
    <span className="inline-flex">
      {!status.isDefault && <ActionButton size="icon" variant="ghost" action={O.setDefaultTaskStatusAction} orgSlug={orgSlug} input={status.id} success="Default status set" aria-label="Make default"><Star /></ActionButton>}
      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Edit status"><Pencil /></Button>} title="Edit status" orgSlug={orgSlug} schema={v.taskStatusSchema} action={O.saveTaskStatusAction} successMessage="Status saved" fields={f} defaultValues={status} transform={(d) => ({ ...d, id: status.id })} />
      <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete status"><Trash2 /></Button>} title="Delete status?" description="Statuses in use by tasks cannot be deleted." destructive confirmLabel="Delete" action={O.deleteTaskStatusAction} orgSlug={orgSlug} buildInput={() => status.id} success="Status deleted" />
    </span>
  );
}

export function CustomFieldEditor({ orgSlug, field }) {
  const f = [{ name: "entity", label: "Applies to", type: "select", options: [{ value: "PROJECT", label: "Projects" }, { value: "TASK", label: "Tasks" }], placeholder: false }, { name: "label", label: "Label", required: true }, { name: "type", label: "Type", type: "select", options: ["TEXT", "NUMBER", "DATE", "SELECT", "CHECKBOX"].map((t) => ({ value: t, label: t.toLowerCase() })), placeholder: false }, { name: "options", label: "Options (for select)", help: "Comma separated", hidden: (vals) => vals.type !== "SELECT" }, { name: "required", label: "Required", type: "checkbox" }];
  if (!field) return <FormDialog trigger={<Button size="sm" variant="outline"><Plus /> Add custom field</Button>} title="New custom field" orgSlug={orgSlug} schema={v.customFieldSchema} action={O.saveCustomFieldAction} successMessage="Field saved" fields={f} defaultValues={{ entity: "PROJECT", type: "TEXT" }} />;
  return (
    <span className="inline-flex">
      <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Edit field"><Pencil /></Button>} title="Edit custom field" orgSlug={orgSlug} schema={v.customFieldSchema} action={O.saveCustomFieldAction} successMessage="Field saved" fields={f} defaultValues={{ ...field, options: field.options.join(", ") }} transform={(d) => ({ ...d, id: field.id })} />
      <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete field"><Trash2 /></Button>} title="Delete custom field?" description="Stored values remain in records but are no longer shown." destructive confirmLabel="Delete" action={O.deleteCustomFieldAction} orgSlug={orgSlug} buildInput={() => field.id} success="Field deleted" />
    </span>
  );
}

const TEMPLATE_HELP = `{"milestones":[{"title":"Discovery","offsetDays":0,"durationDays":14,"tasks":[{"title":"Kick-off","estimatedHours":2,"priority":"HIGH","offsetDays":0}]}],"tasks":[]}`;
export function TemplateEditor({ orgSlug, template }) {
  const f = [{ name: "name", label: "Name", required: true }, { name: "type", label: "Project type", type: "select", options: Object.entries(PROJECT_TYPES).map(([value, label]) => ({ value, label })), placeholder: false }, { name: "description", label: "Description", type: "textarea", rows: 2 }, { name: "data", label: "Structure (JSON)", type: "textarea", rows: 10, help: "Milestones with offset/duration in days from project start and their tasks. Tip: use “Save as template” on an existing project." }];
  return <FormDialog wide trigger={template ? <Button size="icon" variant="ghost" aria-label="Edit template"><Pencil /></Button> : <Button size="sm"><Plus /> New template</Button>} title={template ? "Edit template" : "New project template"} orgSlug={orgSlug} schema={v.templateSchema} action={O.saveTemplateAction} successMessage="Template saved" fields={f}
    defaultValues={template ? { ...template, data: JSON.stringify(template.data, null, 2) } : { type: "WEB_APP", data: JSON.stringify(JSON.parse(TEMPLATE_HELP), null, 2) }} transform={(d) => ({ ...d, id: template?.id })} />;
}

export function DeleteTemplate({ orgSlug, id }) {
  return <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete template"><Trash2 /></Button>} title="Delete template?" destructive confirmLabel="Delete" action={O.deleteTemplateAction} orgSlug={orgSlug} buildInput={() => id} success="Template deleted" />;
}
