"use client";
import { Plus, Pencil, Trash2, CalendarPlus, ArrowRightLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";
import { TIME_OFF_KINDS } from "@/lib/constants";

const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const personalKinds = Object.entries(TIME_OFF_KINDS).filter(([k]) => k !== "HOLIDAY").map(([value, label]) => ({ value, label }));

function fields({ members, holiday }) {
  return [
    !holiday && members && { name: "userId", label: "Person", type: "select", options: members, placeholder: false, required: true, col: 2 },
    !holiday && { name: "kind", label: "Type", type: "select", options: personalKinds, placeholder: false, required: true, col: 2 },
    { name: "startDate", label: "First day", type: "date", required: true },
    { name: "endDate", label: "Last day", type: "date", required: true },
    { name: "note", label: holiday ? "Holiday name" : "Note (only you and people managers see this)", col: 2, required: holiday },
  ].filter(Boolean);
}

/** Add-time-off and add-holiday buttons. `members` (people managers only) lets them record time off for others. */
export function TimeOffButtons({ orgSlug, members, currentUserId, canManage }) {
  const today = iso(new Date());
  return (
    <div className="flex flex-wrap gap-2">
      <FormDialog
        trigger={<Button size="sm"><Plus /> Add time off</Button>}
        title="Add time off"
        description="Your teammates see that you're away so work can be planned around it. The type and note stay private to you and people managers."
        orgSlug={orgSlug}
        schema={v.timeOffSchema}
        action={W.saveTimeOffAction}
        successMessage="Time off saved"
        fields={fields({ members: canManage ? members : null })}
        defaultValues={{ userId: currentUserId, kind: "VACATION", startDate: today, endDate: today }}
      />
      {canManage && (
        <FormDialog
          trigger={<Button size="sm" variant="outline"><CalendarPlus /> Add holiday</Button>}
          title="Add organization holiday"
          description="A day off for everyone. It reduces everyone's capacity and shows on all calendars."
          orgSlug={orgSlug}
          schema={v.timeOffSchema}
          action={W.saveTimeOffAction}
          successMessage="Holiday added"
          fields={fields({ holiday: true })}
          defaultValues={{ kind: "HOLIDAY", startDate: today, endDate: today }}
          transform={(d) => ({ ...d, kind: "HOLIDAY", userId: null })}
        />
      )}
    </div>
  );
}

export function TimeOffRowActions({ entry, orgSlug, members, canManage }) {
  const holiday = entry.kind === "HOLIDAY";
  return (
    <div className="flex justify-end gap-1">
      <FormDialog
        trigger={<Button size="icon" variant="ghost" aria-label="Edit"><Pencil /></Button>}
        title={holiday ? "Edit holiday" : "Edit time off"}
        orgSlug={orgSlug}
        schema={v.timeOffSchema}
        action={W.saveTimeOffAction}
        successMessage="Saved"
        fields={fields({ members: canManage && !holiday ? members : null, holiday })}
        defaultValues={{ ...entry, userId: entry.userId || "", startDate: iso(entry.startDate), endDate: iso(entry.endDate), note: entry.note || "" }}
        transform={(d) => ({ ...d, id: entry.id, ...(holiday ? { kind: "HOLIDAY", userId: null } : canManage ? {} : { userId: entry.userId }) })}
      />
      <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete"><Trash2 /></Button>} title={holiday ? "Remove this holiday?" : "Remove this time off?"} destructive confirmLabel="Remove" action={W.deleteTimeOffAction} orgSlug={orgSlug} input={entry.id} success="Removed" />
    </div>
  );
}

/**
 * Hand open tasks over to a colleague for an absence. `tasks` are the away person's open tasks
 * due by the end of it; `candidates` are colleagues who aren't away themselves.
 */
export function HandoverButton({ absenceId, personName, tasks, candidates, orgSlug, self }) {
  if (!tasks.length) return null;
  const taskOptions = tasks.map((t) => ({ value: t.id, label: `${t.project?.code ? `${t.project.code} · ` : ""}${t.title}${t.dueDate ? ` (due ${iso(t.dueDate)})` : ""}` }));
  return (
    <FormDialog
      trigger={<Button size="sm" variant="outline"><ArrowRightLeft /> Hand over{self ? "" : " tasks"}</Button>}
      title={self ? "Hand over your tasks" : `Hand over ${personName}'s tasks`}
      description="The colleague replaces the person who is away on each task you pick. The note is kept in each task's history and sent to them. Only people who aren't away themselves are listed."
      wide
      orgSlug={orgSlug}
      schema={v.handoverSchema}
      action={W.handOverAction}
      successMessage="Tasks handed over"
      submitLabel="Hand over"
      fields={[
        { name: "toUserId", label: "Hand over to", type: "select", options: candidates, required: true, col: 2 },
        { name: "taskIds", label: "Tasks", type: "multiselect", options: taskOptions, required: true },
        { name: "note", label: "Handover note", type: "textarea", rows: 3, placeholder: "Where things stand, who to ask, links…" },
      ]}
      defaultValues={{ timeOffId: absenceId, toUserId: "", taskIds: tasks.map((t) => t.id), note: "" }}
    />
  );
}
