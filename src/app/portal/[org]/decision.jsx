"use client";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/app/confirm";
import { clientDecideMilestoneAction, decideDeliverableAction } from "@/server/actions/tasks";

/** Approve / request changes for a milestone or deliverable from the client portal. */
export function ClientDecision({ kind, id, title, orgSlug }) {
  const action = kind === "milestone" ? clientDecideMilestoneAction : decideDeliverableAction;
  const input = (decision, text) => (kind === "milestone" ? { milestoneId: id, decision, comment: text || undefined } : { deliverableId: id, decision, feedback: text || undefined });
  return (
    <div className="flex flex-wrap gap-2">
      <ConfirmAction trigger={<Button size="sm"><Check /> Approve</Button>} title={`Approve "${title}"?`} description="Your approval is recorded with your name and the time." confirmLabel="Approve" reason="optional" reasonLabel="Comment (optional)" action={action} orgSlug={orgSlug} buildInput={(r) => input("APPROVED", r)} success="Approved — thank you" />
      <ConfirmAction trigger={<Button size="sm" variant="outline"><X /> Request changes</Button>} title={`Request changes to "${title}"`} description="Tell the team what needs to change." confirmLabel="Send feedback" destructive reason="required" reasonLabel="Feedback" action={action} orgSlug={orgSlug} buildInput={(r) => input("REJECTED", r)} success="Feedback sent to the team" />
    </div>
  );
}
