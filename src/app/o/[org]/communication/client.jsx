"use client";
import { Plus, Trash2, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";

const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function AnnouncementComposer({ orgSlug, projects }) {
  return (
    <div className="flex justify-end">
      <FormDialog wide trigger={<Button size="sm"><Megaphone /> New announcement</Button>} title="Post announcement" description="Everyone who can see it is notified in-app." orgSlug={orgSlug} schema={v.announcementSchema} action={W.postAnnouncementAction} successMessage="Announcement posted"
        fields={[{ name: "title", label: "Title", required: true, col: 2 }, { name: "projectId", label: "Audience", type: "select", options: projects, placeholder: "Whole organization" }, { name: "pinned", label: "Pin to top", type: "checkbox" }, { name: "body", label: "Message", type: "textarea", rows: 6, required: true }]} defaultValues={{}} />
    </div>
  );
}

export function DeleteAnnouncement({ orgSlug, id }) {
  return <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete announcement"><Trash2 /></Button>} title="Delete announcement?" destructive confirmLabel="Delete" action={W.deleteAnnouncementAction} orgSlug={orgSlug} buildInput={() => id} success="Deleted" />;
}

export function MeetingDialog({ orgSlug, projects, members, meeting }) {
  return (
    <FormDialog wide trigger={meeting ? <Button size="sm" variant="outline">Edit meeting</Button> : <Button size="sm"><Plus /> Record meeting</Button>} title={meeting ? "Edit meeting" : "Record a meeting"} orgSlug={orgSlug} schema={v.meetingSchema} action={W.saveMeetingAction} successMessage="Meeting saved"
      fields={[{ name: "title", label: "Title", required: true, col: 2 }, { name: "date", label: "Date & time", type: "datetime", required: true }, { name: "projectId", label: "Project", type: "select", options: projects, placeholder: "Company-wide" }, { name: "attendeeIds", label: "Attendees", type: "multiselect", options: members }, { name: "notes", label: "Notes / minutes", type: "textarea", rows: 8 }]}
      defaultValues={meeting ? { ...meeting, date: new Date(new Date(meeting.date).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), projectId: meeting.projectId || "" } : { date: nowLocal(), attendeeIds: [] }}
      transform={(d) => ({ ...d, id: meeting?.id, date: new Date(d.date).toISOString() })}
      onSuccess={(data) => { if (!meeting && data?.id) window.location.href = `/o/${orgSlug}/communication/meetings/${data.id}`; }} />
  );
}

export function DecisionDialog({ orgSlug, projects, meetingId, projectId }) {
  return (
    <FormDialog wide trigger={<Button size="sm" variant={meetingId ? "outline" : "default"}><Plus /> Record decision</Button>} title="Record a decision" orgSlug={orgSlug} schema={v.decisionSchema} action={W.recordDecisionAction} successMessage="Decision recorded"
      fields={[{ name: "title", label: "Decision", required: true, col: 2 }, { name: "projectId", label: "Project", type: "select", options: projects || [], placeholder: "Company-wide", hidden: !!meetingId }, { name: "decidedAt", label: "Date", type: "date" }, { name: "description", label: "Details", type: "textarea", rows: 3 }, { name: "rationale", label: "Rationale / alternatives considered", type: "textarea", rows: 3 }]}
      defaultValues={{ decidedAt: new Date().toISOString().slice(0, 10), projectId: projectId || "" }} transform={(d) => ({ ...d, meetingId, projectId: meetingId ? projectId : d.projectId })} />
  );
}

export function ActionItemDialog({ orgSlug, meetingId, members, hasProject }) {
  return (
    <FormDialog trigger={<Button size="sm" variant="outline"><Plus /> Action item</Button>} title="Add action item" orgSlug={orgSlug} schema={v.actionItemSchema} action={W.addActionItemAction} successMessage="Action item added"
      fields={[{ name: "text", label: "Action", required: true, col: 2 }, { name: "assigneeId", label: "Owner", type: "select", options: members }, { name: "dueDate", label: "Due date", type: "date" }, hasProject && { name: "createTask", label: "Also create a task in the project", type: "checkbox" }].filter(Boolean)} defaultValues={{ meetingId }} transform={(d) => ({ ...d, meetingId })} />
  );
}
