"use client";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/forms/entity-form";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";
import { BUG_STATUSES, BUG_SEVERITIES, PRIORITIES } from "@/lib/constants";

const o = (m) => Object.entries(m).map(([value, label]) => ({ value, label }));
const DEV_FLOW = ["ASSIGNED", "IN_PROGRESS", "FIXED", "RETESTING"];

export function BugActions({ orgSlug, bug, members, qa, canWork, canEdit }) {
  const statuses = Object.entries(BUG_STATUSES).filter(([k]) => k !== bug.status && (qa || DEV_FLOW.includes(k))).map(([value, label]) => ({ value, label }));
  return (
    <div className="flex flex-wrap gap-2">
      {canWork && <FormDialog trigger={<Button size="sm">Change status</Button>} title="Change bug status" description="Only QA can close or reopen bugs." orgSlug={orgSlug} schema={v.bugStatusSchema} action={W.changeBugStatusAction} successMessage="Status updated" defaultValues={{ bugId: bug.id, status: statuses[0]?.value }} transform={(d) => ({ ...d, bugId: bug.id })}
        fields={[{ name: "status", label: "New status", type: "select", options: statuses, placeholder: false }, { name: "note", label: "Note", type: "textarea", rows: 3 }]} />}
      {canEdit && <FormDialog wide trigger={<Button size="sm" variant="outline">Edit</Button>} title="Edit bug" orgSlug={orgSlug} schema={v.bugSchema} action={W.saveBugAction} successMessage="Bug updated" defaultValues={{ ...bug, assigneeId: bug.assigneeId || "", releaseId: bug.releaseId || "" }} transform={(d) => ({ ...d, id: bug.id, projectId: bug.projectId })}
        fields={[{ name: "title", label: "Title", required: true, col: 2 }, { name: "severity", label: "Severity", type: "select", options: o(BUG_SEVERITIES), placeholder: false }, { name: "priority", label: "Priority", type: "select", options: o(PRIORITIES), placeholder: false }, { name: "assigneeId", label: "Assignee", type: "select", options: members }, { name: "environment", label: "Environment" }, { name: "stepsToReproduce", label: "Steps to reproduce", type: "textarea", rows: 4 }, { name: "expectedResult", label: "Expected result", type: "textarea", rows: 2 }, { name: "actualResult", label: "Actual result", type: "textarea", rows: 2 }, { name: "description", label: "Additional details", type: "textarea", rows: 2 }]} />}
    </div>
  );
}
