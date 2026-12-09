"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus, Pencil, Send, ThumbsUp, ThumbsDown, Trash2, ChevronDown, ChevronRight, Flag, PackageCheck, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress, EmptyState } from "@/components/ui/misc";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction, ActionButton } from "@/components/app/confirm";
import { MilestoneBadge } from "@/components/app/badges";
import * as A from "@/server/actions/tasks";
import * as v from "@/lib/validation";
import { money, fmtDate, fmtDateTime, cn } from "@/lib/utils";

const DAY = 86400000;
const DELIV_TONE = { PENDING: "slate", SUBMITTED: "amber", APPROVED: "green", REJECTED: "red" };

export function MilestoneTimeline({ milestones }) {
  const dated = milestones.filter((m) => m.deadline);
  if (dated.length === 0) return null;
  const starts = dated.map((m) => new Date(m.startDate || m.createdAt).getTime());
  const ends = dated.map((m) => new Date(m.deadline).getTime() + DAY);
  const min = Math.min(...starts, Date.now()) - DAY, max = Math.max(...ends, Date.now()) + 3 * DAY;
  const pos = (t) => `${((t - min) / (max - min)) * 100}%`;
  const color = (m) => (m.approvalStatus === "APPROVED" ? "bg-emerald-500" : new Date(m.deadline).getTime() + DAY < Date.now() ? "bg-red-500" : m.approvalStatus === "SUBMITTED" || m.approvalStatus === "AWAITING_CLIENT" ? "bg-amber-500" : "bg-[#257de0]");
  return (
    <div className="mb-6 overflow-x-auto rounded-lg border bg-white p-4">
      <div className="relative min-w-[640px]" style={{ height: dated.length * 30 + 24 }}>
        <span className="absolute bottom-0 top-0 w-px bg-red-400" style={{ left: pos(Date.now()) }} title="Today" />
        <span className="absolute -top-0.5 -translate-x-1/2 text-[10px] text-red-500" style={{ left: pos(Date.now()) }}>Today</span>
        {dated.map((m, i) => {
          const s = new Date(m.startDate || m.createdAt).getTime(), e = new Date(m.deadline).getTime() + DAY;
          return (
            <div key={m.id} className="absolute flex items-center" style={{ top: 16 + i * 30, left: pos(Math.min(s, e - DAY)), width: `calc(${pos(e)} - ${pos(Math.min(s, e - DAY))})`, minWidth: 8 }}>
              <div className={cn("relative h-5 w-full overflow-hidden rounded", color(m), "opacity-90")} title={`${m.title}: ${fmtDate(m.startDate || m.createdAt)} → ${fmtDate(m.deadline)} · ${m.progress}%`}>
                <div className="absolute inset-y-0 left-0 bg-black/15" style={{ width: `${m.progress}%` }} />
              </div>
              <span className="ml-2 whitespace-nowrap text-xs text-slate-700">{m.title} · {m.progress}%</span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-[#257de0]" />In progress</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-amber-500" />Awaiting approval</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-emerald-500" />Approved</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-red-500" />Past deadline</span>
        <span>Darker fill = progress</span>
      </div>
    </div>
  );
}

/**
 * Milestone list with the full approval workflow.
 * perms: { manage, approve, approveDeliverables, finance, userId }
 */
export function MilestoneList({ milestones, orgSlug, perms, project, members = [], tasks = [], showProject }) {
  const [open, setOpen] = useState(null);
  const msFields = (pid) => [
    { name: "title", label: "Title", required: true, col: 2 },
    { name: "responsibleId", label: "Responsible person", type: "select", options: members },
    { name: "progressMode", label: "Progress", type: "select", options: [{ value: "AUTO", label: "Automatic (from tasks)" }, { value: "MANUAL", label: "Manual (with reason)" }], placeholder: false },
    { name: "startDate", label: "Start date", type: "date" },
    { name: "deadline", label: "Deadline", type: "date" },
    perms.finance && { name: "paymentAmount", label: `Payment amount${project ? ` (${project.currency})` : ""}`, type: "money" },
    { name: "clientApprovalRequired", label: "Client approval required", type: "checkbox", help: "After manager approval, the client approves in the portal." },
    { name: "taskIds", label: "Linked tasks", type: "multiselect", options: tasks.filter((t) => !pid || t.projectId === pid) },
    { name: "description", label: "Description / deliverables summary", type: "textarea", rows: 3 },
  ].filter(Boolean);
  const d = (x) => (x ? String(x).slice(0, 10) : "");
  return (
    <div className="space-y-3">
      {perms.manage && project && (
        <div className="flex justify-end">
          <FormDialog wide trigger={<Button size="sm"><Plus /> New milestone</Button>} title="New milestone" orgSlug={orgSlug} schema={v.milestoneSchema} action={A.saveMilestoneAction} successMessage="Milestone created" fields={msFields(project.id)} defaultValues={{ projectId: project.id, progressMode: "AUTO", paymentAmount: "", taskIds: [], clientApprovalRequired: project.clientApprovalRequired }} />
        </div>
      )}
      {milestones.length === 0 && <EmptyState icon={Flag} title="No milestones" description="Milestones group tasks into deliverable phases with approvals and payments." />}
      {milestones.map((m) => {
        const expanded = open === m.id;
        const late = m.deadline && new Date(m.deadline).getTime() + DAY < Date.now() && m.approvalStatus !== "APPROVED";
        const canSubmit = (perms.manage || m.responsibleId === perms.userId) && ["DRAFT", "REJECTED"].includes(m.approvalStatus);
        return (
          <div key={m.id} className="rounded-lg border bg-white">
            <div className="flex flex-wrap items-center gap-3 p-4">
              <button onClick={() => setOpen(expanded ? null : m.id)} aria-label="Toggle details" className="text-muted-foreground">{expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{m.title}</span>
                  <MilestoneBadge status={m.approvalStatus} />
                  {late && <Badge tone="red">Past deadline</Badge>}
                  {m.clientApprovalRequired && <Badge tone="indigo">Client approval</Badge>}
                  <Badge tone="slate">{m.progressMode === "AUTO" ? "Auto progress" : "Manual progress"}</Badge>
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {showProject && <><Link className="hover:text-primary" href={`/o/${orgSlug}/projects/${m.project.id}/milestones`}>{m.project.name}</Link> · </>}
                  {fmtDate(m.startDate)} → {fmtDate(m.deadline)} · {m.taskDone}/{m.taskTotal} tasks done
                  {perms.finance && Number(m.paymentAmount) > 0 && <> · Payment {money(m.paymentAmount, m.project.currency)} ({money(m.paid, m.project.currency)} received)</>}
                </div>
              </div>
              <div className="flex w-40 items-center gap-2"><Progress value={m.progress} tone={m.approvalStatus === "APPROVED" ? "green" : undefined} /><span className="w-9 text-right text-xs tabular-nums">{m.progress}%</span></div>
              <div className="flex flex-wrap gap-1.5">
                {canSubmit && <ConfirmAction trigger={<Button size="sm" variant="outline"><Send /> Submit</Button>} title="Submit milestone for approval" reason="optional" reasonLabel="Comment" action={A.submitMilestoneAction} orgSlug={orgSlug} buildInput={(r) => ({ milestoneId: m.id, comment: r })} success="Submitted for approval" />}
                {perms.approve && m.approvalStatus === "SUBMITTED" && (
                  <>
                    <ConfirmAction trigger={<Button size="sm" className="bg-emerald-600 hover:bg-emerald-700"><ThumbsUp /> Approve</Button>} title="Approve milestone" description={m.clientApprovalRequired ? "It will then be sent to the client for approval." : undefined} reason="optional" reasonLabel="Comment" action={A.decideMilestoneAction} orgSlug={orgSlug} buildInput={(r) => ({ milestoneId: m.id, decision: "APPROVED", comment: r })} success="Milestone approved" />
                    <ConfirmAction trigger={<Button size="sm" variant="outline" className="text-red-700"><ThumbsDown /> Reject</Button>} title="Reject milestone" reason="required" reasonLabel="Reason" destructive action={A.decideMilestoneAction} orgSlug={orgSlug} buildInput={(r) => ({ milestoneId: m.id, decision: "REJECTED", comment: r })} success="Milestone rejected" />
                  </>
                )}
                {perms.manage && m.progressMode === "MANUAL" && m.approvalStatus !== "APPROVED" && (
                  <FormDialog trigger={<Button size="sm" variant="outline"><SlidersHorizontal /> Progress</Button>} title="Update progress manually" description="The previous value, new value and reason are recorded." orgSlug={orgSlug} schema={v.milestoneProgressSchema} action={A.milestoneProgressAction} successMessage="Progress updated"
                    fields={[{ name: "progress", label: "Progress (%)", type: "number", min: 0, max: 100, required: true }, { name: "reason", label: "Reason", type: "textarea", rows: 2, required: true }]} defaultValues={{ milestoneId: m.id, progress: m.manualProgress }} transform={(x) => ({ ...x, milestoneId: m.id })} />
                )}
                {perms.manage && m.approvalStatus !== "APPROVED" && (
                  <FormDialog wide trigger={<Button size="sm" variant="ghost" aria-label="Edit milestone"><Pencil /></Button>} title="Edit milestone" orgSlug={orgSlug} schema={v.milestoneSchema} action={A.saveMilestoneAction} successMessage="Milestone saved" fields={msFields(m.projectId)}
                    defaultValues={{ ...m, startDate: d(m.startDate), deadline: d(m.deadline), responsibleId: m.responsibleId || "", taskIds: m.tasks.map((t) => t.id), paymentAmount: m.paymentAmount }} transform={(x) => ({ ...x, id: m.id, projectId: m.projectId, paymentAmount: perms.finance ? x.paymentAmount : m.paymentAmount })} />
                )}
                {perms.manage && m.approvalStatus !== "APPROVED" && <ConfirmAction trigger={<Button size="sm" variant="ghost" className="text-red-600" aria-label="Delete milestone"><Trash2 /></Button>} title="Delete milestone?" description="Linked tasks are kept and unlinked." destructive confirmLabel="Delete" action={A.deleteMilestoneAction} orgSlug={orgSlug} buildInput={() => m.id} success="Milestone deleted" />}
              </div>
            </div>
            {expanded && (
              <div className="grid gap-6 border-t bg-slate-50/50 p-4 md:grid-cols-2">
                <div>
                  <div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-semibold">Deliverables</h4>
                    {perms.manage && <FormDialog trigger={<Button size="sm" variant="outline"><Plus /> Add</Button>} title="Add deliverable" orgSlug={orgSlug} schema={v.deliverableSchema} action={A.saveDeliverableAction} successMessage="Deliverable added" fields={[{ name: "title", label: "Title", required: true, col: 2 }, { name: "description", label: "Description", type: "textarea", rows: 3 }, { name: "clientVisible", label: "Visible to client", type: "checkbox" }]} defaultValues={{ projectId: m.projectId, milestoneId: m.id, clientVisible: true }} transform={(x) => ({ ...x, projectId: m.projectId, milestoneId: m.id })} />}
                  </div>
                  {m.deliverables.length === 0 ? <p className="text-sm text-muted-foreground">No deliverables.</p> : (
                    <ul className="space-y-2">
                      {m.deliverables.map((dl) => (
                        <li key={dl.id} className="rounded-md border bg-white p-2.5 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-medium"><PackageCheck className="size-4 text-muted-foreground" />{dl.title}</span>
                            <span className="flex items-center gap-1.5">
                              <Badge tone={DELIV_TONE[dl.status]}>{dl.status.toLowerCase()}</Badge>
                              {perms.manage && ["PENDING", "REJECTED"].includes(dl.status) && <ActionButton size="sm" variant="outline" action={A.submitDeliverableAction} orgSlug={orgSlug} input={dl.id} success="Deliverable submitted">Submit</ActionButton>}
                              {perms.approveDeliverables && dl.status === "SUBMITTED" && (
                                <>
                                  <ConfirmAction trigger={<Button size="sm" variant="outline" className="text-emerald-700">Approve</Button>} title="Approve deliverable" reason="optional" reasonLabel="Feedback" action={A.decideDeliverableAction} orgSlug={orgSlug} buildInput={(r) => ({ deliverableId: dl.id, decision: "APPROVED", feedback: r })} success="Deliverable approved" />
                                  <ConfirmAction trigger={<Button size="sm" variant="outline" className="text-red-700">Reject</Button>} title="Reject deliverable" reason="required" reasonLabel="Feedback" destructive action={A.decideDeliverableAction} orgSlug={orgSlug} buildInput={(r) => ({ deliverableId: dl.id, decision: "REJECTED", feedback: r })} success="Deliverable rejected" />
                                </>
                              )}
                              {perms.manage && dl.status !== "APPROVED" && <ConfirmAction trigger={<button aria-label="Delete deliverable"><Trash2 className="size-3.5 text-muted-foreground" /></button>} title="Delete deliverable?" destructive confirmLabel="Delete" action={A.deleteDeliverableAction} orgSlug={orgSlug} buildInput={() => dl.id} success="Deliverable deleted" />}
                            </span>
                          </div>
                          {dl.description && <p className="mt-1 text-slate-600">{dl.description}</p>}
                          {dl.feedback && <p className="mt-1 text-xs text-muted-foreground">Feedback: “{dl.feedback}”</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.description && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">{m.description}</p>}
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-semibold">Approval & progress history</h4>
                  {[...(m.approvals || []).map((a) => ({ ...a, k: "a" })), ...(m.progressLogs || []).map((p) => ({ ...p, k: "p" }))].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).map((h) => (
                    <div key={h.id} className="mb-2 text-sm">
                      {h.k === "a" ? <><b>{h.stage.toLowerCase()}</b> · {h.decision.toLowerCase()} by {h.actorName}</> : <>Progress {h.previous}% → {h.next}% by {h.userName}</>}
                      <span className="text-xs text-muted-foreground"> · {fmtDateTime(h.createdAt)}</span>
                      {(h.comment || h.reason) && <div className="text-xs text-slate-600">“{h.comment || h.reason}”</div>}
                    </div>
                  ))}
                  {!(m.approvals?.length || m.progressLogs?.length) && <p className="text-sm text-muted-foreground">No history yet.</p>}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
