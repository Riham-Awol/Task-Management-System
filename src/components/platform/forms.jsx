"use client";
import { toast } from "sonner";
import { FormDialog, EntityForm } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/app/use-action";
import * as A from "@/server/actions/platform";

export function ScheduleDialog({ orgSlug, opts, schedule, trigger }) {
  const s = schedule;
  return (
    <FormDialog
      wide
      trigger={trigger}
      title={s ? "Edit scheduled report" : "Schedule a report"}
      description="Each recipient gets the report generated with their own permissions and department scope. Times are UTC."
      orgSlug={orgSlug}
      action={A.saveScheduleAction}
      transform={(r) => ({ ...r, id: r.id || null, enabled: !!r.enabled, recipientIds: r.recipientIds?.length ? r.recipientIds : [] })}
      defaultValues={s ? { id: s.id, name: s.name, reportKey: s.reportKey, format: s.format, frequency: s.frequency, dayOfWeek: s.dayOfWeek ?? "1", dayOfMonth: s.dayOfMonth ?? "1", hourUtc: s.hourUtc, recipientIds: s.recipientIds, enabled: s.enabled } : { id: "", name: "", reportKey: opts.reports[0]?.value || "", format: "xlsx", frequency: "WEEKLY", dayOfWeek: "1", dayOfMonth: "1", hourUtc: "6", recipientIds: [opts.me], enabled: true }}
      fields={[
        { name: "name", label: "Name", required: true, col: 2, placeholder: "Monday cost summary" },
        { name: "reportKey", label: "Report", type: "select", placeholder: false, options: opts.reports, col: 2 },
        { name: "frequency", label: "Frequency", type: "select", placeholder: false, options: [{ value: "DAILY", label: "Daily" }, { value: "WEEKLY", label: "Weekly" }, { value: "MONTHLY", label: "Monthly" }] },
        { name: "dayOfWeek", label: "Day of week", type: "select", placeholder: false, options: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => ({ value: String(i), label: d })), hidden: (v) => v.frequency !== "WEEKLY" },
        { name: "dayOfMonth", label: "Day of month", type: "number", min: 1, max: 31, help: "31 = last day of the month", hidden: (v) => v.frequency !== "MONTHLY" },
        { name: "hourUtc", label: "Hour (UTC)", type: "number", min: 0, max: 23 },
        { name: "format", label: "Format", type: "select", placeholder: false, options: [{ value: "xlsx", label: "Excel" }, { value: "csv", label: "CSV" }, { value: "pdf", label: "PDF" }] },
        { name: "recipientIds", label: opts.canSendToOthers ? "Recipients" : "Recipients (only yourself without automation rights)", type: "multiselect", options: opts.canSendToOthers ? opts.members : opts.members.filter((m) => m.value === opts.me) },
        { name: "enabled", label: "Enabled", type: "checkbox" },
      ]}
      successMessage="Schedule saved"
    />
  );
}

export function RunScheduleNow({ orgSlug, id }) {
  const { run, pending } = useAction();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={async () => {
      const r = await run(A.runScheduleNowAction, orgSlug, id, { success: null });
      if (r?.ok) toast.success(`Delivered to ${r.data.delivered} recipient(s)${r.data.skipped.length ? `; skipped ${r.data.skipped.length}` : ""}`);
    }}>Run now</Button>
  );
}

// ───────── Assistant ─────────
