"use client";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { FormDialog } from "@/components/forms/entity-form";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";
import { RISK_STATUSES, CHANGE_REQUEST_STATUSES } from "@/lib/constants";
import { money, fmtDate } from "@/lib/utils";

const o = (m) => Object.entries(m).map(([value, label]) => ({ value, label }));
const LEVELS = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} — ${["Very low", "Low", "Medium", "High", "Very high"][n - 1]}` }));
const scoreTone = (s) => (s >= 15 ? "red" : s >= 8 ? "amber" : "green");

export function RiskRegister({ risks, orgSlug, projectId, members, canManage }) {
  const fields = [
    { name: "title", label: "Risk", required: true, col: 2 },
    { name: "probability", label: "Probability", type: "select", options: LEVELS, placeholder: false },
    { name: "impact", label: "Impact", type: "select", options: LEVELS, placeholder: false },
    { name: "status", label: "Status", type: "select", options: o(RISK_STATUSES), placeholder: false },
    { name: "ownerId", label: "Owner", type: "select", options: members },
    { name: "description", label: "Description", type: "textarea", rows: 2 },
    { name: "mitigation", label: "Mitigation plan", type: "textarea", rows: 3 },
  ];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Score = probability × impact (1–25). 15+ is high, 8–14 medium.</p>
        {canManage && <FormDialog wide trigger={<Button size="sm"><Plus /> Add risk</Button>} title="Add risk" orgSlug={orgSlug} schema={v.riskSchema} action={W.saveRiskAction} successMessage="Risk saved" fields={fields} defaultValues={{ projectId, probability: "3", impact: "3", status: "OPEN" }} transform={(d) => ({ ...d, projectId })} />}
      </div>
      <div className="overflow-hidden rounded-lg border bg-white">
        {risks.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No risks recorded.</p> : (
          <Table>
            <THead><TR><TH>Risk</TH><TH className="text-center">P</TH><TH className="text-center">I</TH><TH>Score</TH><TH>Status</TH><TH>Owner</TH><TH>Mitigation</TH>{canManage && <TH />}</TR></THead>
            <TBody>{risks.map((r) => {
              const s = r.probability * r.impact;
              return (
                <TR key={r.id}>
                  <TD><div className="font-medium">{r.title}</div>{r.description && <div className="max-w-sm text-xs text-muted-foreground">{r.description}</div>}</TD>
                  <TD className="text-center">{r.probability}</TD><TD className="text-center">{r.impact}</TD>
                  <TD><Badge tone={scoreTone(s)}>{s} · {s >= 15 ? "High" : s >= 8 ? "Medium" : "Low"}</Badge></TD>
                  <TD><Badge tone={r.status === "CLOSED" ? "slate" : r.status === "OCCURRED" ? "red" : "blue"}>{RISK_STATUSES[r.status]}</Badge></TD>
                  <TD className="text-sm">{r.ownerName || "—"}</TD>
                  <TD className="max-w-xs text-sm text-slate-600">{r.mitigation || "—"}</TD>
                  {canManage && <TD><FormDialog wide trigger={<Button size="sm" variant="ghost">Edit</Button>} title="Edit risk" orgSlug={orgSlug} schema={v.riskSchema} action={W.saveRiskAction} successMessage="Risk saved" fields={fields} defaultValues={{ ...r, probability: String(r.probability), impact: String(r.impact), ownerId: r.ownerId || "" }} transform={(d) => ({ ...d, id: r.id, projectId })} /></TD>}
                </TR>
              );
            })}</TBody>
          </Table>
        )}
      </div>
    </div>
  );
}

const CR_TONE = { PROPOSED: "slate", UNDER_REVIEW: "amber", APPROVED: "green", REJECTED: "red", IMPLEMENTED: "indigo" };

export function ChangeRequests({ items, orgSlug, projectId, currency, canCreate, canDecide, canApplyBudget }) {
  const fields = [
    { name: "title", label: "Change", required: true, col: 2 },
    { name: "requestedBy", label: "Requested by", placeholder: "Client name / stakeholder" },
    { name: "costImpact", label: `Cost impact (${currency})`, type: "money" },
    { name: "scheduleImpactDays", label: "Schedule impact (days)", type: "number", step: "1" },
    { name: "description", label: "Description", type: "textarea", rows: 3 },
    { name: "reason", label: "Reason / justification", type: "textarea", rows: 2 },
  ];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Approved changes can optionally add their cost impact to the contract value and move the deadline; both are recorded in the budget history and audit trail.</p>
        {canCreate && <FormDialog wide trigger={<Button size="sm"><Plus /> Change request</Button>} title="New change request" orgSlug={orgSlug} schema={v.changeRequestSchema} action={W.saveChangeRequestAction} successMessage="Change request logged" fields={fields} defaultValues={{ projectId, costImpact: "", scheduleImpactDays: 0 }} transform={(d) => ({ ...d, projectId })} />}
      </div>
      <div className="overflow-hidden rounded-lg border bg-white">
        {items.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No change requests.</p> : (
          <Table>
            <THead><TR><TH>Change</TH><TH>Requested by</TH><TH className="text-right">Cost impact</TH><TH className="text-right">Schedule</TH><TH>Status</TH><TH>Decision</TH>{canDecide && <TH />}</TR></THead>
            <TBody>{items.map((c) => (
              <TR key={c.id}>
                <TD><div className="font-medium">{c.title}</div>{c.description && <div className="max-w-md text-xs text-muted-foreground">{c.description}</div>}<div className="text-[11px] text-muted-foreground">Logged {fmtDate(c.createdAt)}</div></TD>
                <TD className="text-sm">{c.requestedBy || "—"}</TD>
                <TD className="text-right tabular-nums">{money(c.costImpact, currency)}</TD>
                <TD className="text-right tabular-nums">{c.scheduleImpactDays ? `${c.scheduleImpactDays > 0 ? "+" : ""}${c.scheduleImpactDays}d` : "—"}</TD>
                <TD><Badge tone={CR_TONE[c.status]}>{CHANGE_REQUEST_STATUSES[c.status]}</Badge></TD>
                <TD className="text-xs text-muted-foreground">{c.decidedAt ? <>{c.decidedByName} · {fmtDate(c.decidedAt)}{c.decisionNote && <div>“{c.decisionNote}”</div>}</> : "—"}</TD>
                {canDecide && (
                  <TD>{!["REJECTED", "IMPLEMENTED"].includes(c.status) && (
                    <FormDialog trigger={<Button size="sm" variant="outline">Decide</Button>} title={`Decide: ${c.title}`} orgSlug={orgSlug} schema={v.changeRequestDecisionSchema} action={W.decideChangeRequestAction} successMessage="Change request updated" defaultValues={{ changeRequestId: c.id, status: c.status === "APPROVED" ? "IMPLEMENTED" : "APPROVED", applyToBudget: false }} transform={(d) => ({ ...d, changeRequestId: c.id })}
                      fields={[{ name: "status", label: "Decision", type: "select", options: o(CHANGE_REQUEST_STATUSES).filter((x) => x.value !== "PROPOSED"), placeholder: false }, { name: "note", label: "Note", type: "textarea", rows: 2 }, canApplyBudget && c.status !== "APPROVED" && { name: "applyToBudget", label: "Apply cost impact to contract value and schedule impact to deadline", type: "checkbox", hidden: (vals) => vals.status !== "APPROVED" }].filter(Boolean)} />
                  )}</TD>
                )}
              </TR>
            ))}</TBody>
          </Table>
        )}
      </div>
    </div>
  );
}
