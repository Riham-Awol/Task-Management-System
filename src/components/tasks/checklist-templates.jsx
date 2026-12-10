"use client";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import { useAction } from "@/components/app/use-action";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";

const fields = [
  { name: "name", label: "Name", required: true, placeholder: "e.g. Release checklist", col: 2 },
  { name: "items", label: "Items (one per line)", type: "textarea", rows: 10, required: true, help: "Up to 50 items. Blank lines are ignored." },
];

export function ChecklistTemplateEditor({ orgSlug, template }) {
  return (
    <FormDialog
      trigger={template ? <Button size="icon" variant="ghost" aria-label={`Edit ${template.name}`}><Pencil /></Button> : <Button size="sm"><Plus /> New checklist</Button>}
      title={template ? "Edit checklist template" : "New checklist template"}
      description="Anyone who can edit a task can add these items to its checklist in one step. Existing tasks don't change when you edit a template."
      orgSlug={orgSlug}
      schema={v.checklistTemplateSchema}
      action={W.saveChecklistTemplateAction}
      successMessage="Checklist saved"
      fields={fields}
      defaultValues={template ? { id: template.id, name: template.name, items: template.items.join("\n") } : { name: "", items: "" }}
    />
  );
}

export function DeleteChecklistTemplate({ orgSlug, template }) {
  return <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label={`Delete ${template.name}`}><Trash2 /></Button>} title={`Delete "${template.name}"?`} description="Checklists already added to tasks stay as they are." destructive confirmLabel="Delete" action={W.deleteChecklistTemplateAction} orgSlug={orgSlug} input={template.id} success="Checklist deleted" />;
}

/** "Add from template" picker on a task's checklist. */
export function ApplyChecklistTemplate({ orgSlug, taskId, templates }) {
  const { run, pending } = useAction();
  if (!templates.length) return null;
  return (
    <NativeSelect
      aria-label="Add items from a checklist template"
      value=""
      disabled={pending}
      className="h-8 w-auto text-xs"
      onChange={(e) => {
        const templateId = e.target.value;
        if (!templateId) return;
        run(W.applyChecklistTemplateAction, orgSlug, { taskId, templateId }, {
          onSuccess: (d) => toast.success(d.added ? `Added ${d.added} item${d.added === 1 ? "" : "s"}${d.skipped ? ` (${d.skipped} already there)` : ""}` : "All of these items are already on the checklist"),
        });
      }}
    >
      <option value="">Add from template…</option>
      {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.items.length})</option>)}
    </NativeSelect>
  );
}
