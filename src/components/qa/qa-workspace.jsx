"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus, Play, Power, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { FormDialog } from "@/components/forms/entity-form";
import { ActionButton } from "@/components/app/confirm";
import { BugStatusBadge, SeverityBadge, PriorityBadge } from "@/components/app/badges";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";
import { BUG_SEVERITIES, PRIORITIES, TEST_RESULTS, BACKLOG_TYPES, BACKLOG_STATUSES, RELEASE_STATUSES, DEPLOY_ENVIRONMENTS, DEPLOY_STATUSES } from "@/lib/constants";
import { fmtDate, fmtDateTime, cn } from "@/lib/utils";

const o = (m) => Object.entries(m).map(([value, label]) => ({ value, label }));
const RESULT_TONE = { PASSED: "green", FAILED: "red", BLOCKED: "amber", SKIPPED: "slate" };
const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function QaWorkspace({ data, orgSlug, projectId }) {
  const [tab, setTab] = useState("bugs");
  const { perms } = data;
  const projField = !projectId && { name: "projectId", label: "Project", type: "select", options: data.projects, required: true };
  const pdef = projectId ? { projectId } : {};
  const fix = (d) => ({ ...d, projectId: projectId || d.projectId });
  const relOpts = data.releases.map((r) => ({ value: r.id, label: `${r.version}${projectId ? "" : ` · ${r.project.name}`}` }));
  const tabs = [["bugs", `Bugs (${data.bugs.filter((b) => b.status !== "CLOSED").length} open)`], ["tests", `Test cases (${data.testCases.length})`], ["releases", `Releases & deployments`], ["backlog", `Feature requests & tech debt (${data.backlog.length})`]];
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1 border-b">
        {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium", tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</button>)}
      </div>

      {tab === "bugs" && (
        <div className="space-y-3">
          {perms.report && <div className="flex justify-end"><FormDialog wide trigger={<Button size="sm"><Plus /> Report bug</Button>} title="Report a bug" orgSlug={orgSlug} schema={v.bugSchema} action={W.saveBugAction} successMessage="Bug reported" defaultValues={{ ...pdef, severity: "MAJOR", priority: "MEDIUM" }} transform={fix}
            fields={[projField, { name: "title", label: "Title", required: true, col: 2 }, { name: "severity", label: "Severity", type: "select", options: o(BUG_SEVERITIES), placeholder: false }, { name: "priority", label: "Priority", type: "select", options: o(PRIORITIES), placeholder: false }, { name: "assigneeId", label: "Assign to", type: "select", options: data.members }, { name: "releaseId", label: "Found in release", type: "select", options: relOpts }, { name: "environment", label: "Environment", placeholder: "Chrome 120 / staging" }, { name: "stepsToReproduce", label: "Steps to reproduce", type: "textarea", rows: 4 }, { name: "expectedResult", label: "Expected result", type: "textarea", rows: 2 }, { name: "actualResult", label: "Actual result", type: "textarea", rows: 2 }, { name: "description", label: "Additional details", type: "textarea", rows: 2 }].filter(Boolean)} /></div>}
          <div className="overflow-hidden rounded-lg border bg-white">
            {data.bugs.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No bugs reported.</p> : (
              <Table>
                <THead><TR><TH>#</TH><TH>Title</TH>{!projectId && <TH>Project</TH>}<TH>Severity</TH><TH>Priority</TH><TH>Status</TH><TH>Assignee</TH><TH>Reported</TH></TR></THead>
                <TBody>{data.bugs.map((b) => (
                  <TR key={b.id}>
                    <TD className="font-mono text-xs text-muted-foreground">BUG-{b.number}</TD>
                    <TD><Link href={`/o/${orgSlug}/qa/bugs/${b.id}`} className="font-medium hover:text-primary">{b.title}</Link></TD>
                    {!projectId && <TD className="text-sm">{b.project.name}</TD>}
                    <TD><SeverityBadge severity={b.severity} /></TD>
                    <TD><PriorityBadge priority={b.priority} /></TD>
                    <TD><BugStatusBadge status={b.status} /></TD>
                    <TD className="text-sm">{b.assignee || <span className="text-amber-700">Unassigned</span>}</TD>
                    <TD className="text-xs text-muted-foreground">{b.reporter} · {fmtDate(b.createdAt)}</TD>
                  </TR>
                ))}</TBody>
              </Table>
            )}
          </div>
        </div>
      )}

      {tab === "tests" && (
        <div className="space-y-3">
          {perms.manage && <div className="flex justify-end"><FormDialog wide trigger={<Button size="sm"><Plus /> Test case</Button>} title="New test case" orgSlug={orgSlug} schema={v.testCaseSchema} action={W.saveTestCaseAction} successMessage="Test case created" defaultValues={{ ...pdef, priority: "MEDIUM" }} transform={fix}
            fields={[projField, { name: "title", label: "Title", required: true, col: 2 }, { name: "priority", label: "Priority", type: "select", options: o(PRIORITIES), placeholder: false }, { name: "preconditions", label: "Preconditions", type: "textarea", rows: 2 }, { name: "steps", label: "Steps", type: "textarea", rows: 4 }, { name: "expectedResult", label: "Expected result", type: "textarea", rows: 2 }, { name: "description", label: "Description", type: "textarea", rows: 2 }].filter(Boolean)} /></div>}
          <div className="overflow-hidden rounded-lg border bg-white">
            {data.testCases.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No test cases.</p> : (
              <Table>
                <THead><TR><TH>Test case</TH>{!projectId && <TH>Project</TH>}<TH>Priority</TH><TH>Last result</TH><TH>Status</TH>{perms.manage && <TH />}</TR></THead>
                <TBody>{data.testCases.map((tc) => {
                  const last = tc.executions[0];
                  return (
                    <TR key={tc.id} className={tc.active ? "" : "opacity-60"}>
                      <TD><div className="font-medium">{tc.title}</div>{tc.steps && <div className="line-clamp-1 max-w-md text-xs text-muted-foreground">{tc.steps}</div>}</TD>
                      {!projectId && <TD className="text-sm">{tc.project.name}</TD>}
                      <TD><PriorityBadge priority={tc.priority} /></TD>
                      <TD>{last ? <><Badge tone={RESULT_TONE[last.result]}>{TEST_RESULTS[last.result]}</Badge><div className="text-[11px] text-muted-foreground">{fmtDate(last.executedAt)}</div></> : <span className="text-xs text-muted-foreground">Never run</span>}</TD>
                      <TD>{tc.active ? <Badge tone="green">Active</Badge> : <Badge tone="slate">Inactive</Badge>}</TD>
                      {perms.manage && (
                        <TD className="whitespace-nowrap text-right">
                          {tc.active && <FormDialog trigger={<Button size="sm" variant="outline"><Play /> Record run</Button>} title={`Run: ${tc.title}`} description={tc.expectedResult ? `Expected: ${tc.expectedResult}` : undefined} orgSlug={orgSlug} schema={v.testExecutionSchema} action={W.recordExecutionAction} successMessage="Result recorded" defaultValues={{ testCaseId: tc.id, result: "PASSED" }} transform={(d) => ({ ...d, testCaseId: tc.id })}
                            fields={[{ name: "result", label: "Result", type: "select", options: o(TEST_RESULTS), placeholder: false }, { name: "releaseId", label: "Release", type: "select", options: data.releases.filter((r) => r.projectId === tc.projectId).map((r) => ({ value: r.id, label: r.version })) }, { name: "bugId", label: "Linked bug", type: "select", options: data.bugs.filter((b) => b.projectId === tc.projectId).map((b) => ({ value: b.id, label: `BUG-${b.number} ${b.title}` })) }, { name: "notes", label: "Notes", type: "textarea", rows: 3 }]} />}
                          <ActionButton size="icon" variant="ghost" action={W.toggleTestCaseAction} orgSlug={orgSlug} input={tc.id} success={tc.active ? "Deactivated" : "Activated"} aria-label="Toggle active"><Power /></ActionButton>
                        </TD>
                      )}
                    </TR>
                  );
                })}</TBody>
              </Table>
            )}
          </div>
        </div>
      )}

      {tab === "releases" && (
        <div className="space-y-6">
          {perms.manage && (
            <div className="flex justify-end gap-2">
              <FormDialog trigger={<Button size="sm" variant="outline"><Plus /> Release</Button>} title="New release" orgSlug={orgSlug} schema={v.releaseSchema} action={W.saveReleaseAction} successMessage="Release saved" defaultValues={{ ...pdef, status: "PLANNED" }} transform={fix}
                fields={[projField, { name: "version", label: "Version", required: true, placeholder: "1.4.0" }, { name: "name", label: "Name" }, { name: "status", label: "Status", type: "select", options: o(RELEASE_STATUSES), placeholder: false }, { name: "releaseDate", label: "Release date", type: "date" }, { name: "notes", label: "Release notes", type: "textarea", rows: 5 }].filter(Boolean)} />
              <FormDialog trigger={<Button size="sm"><Rocket /> Record deployment</Button>} title="Record a deployment" orgSlug={orgSlug} schema={v.deploymentSchema} action={W.recordDeploymentAction} successMessage="Deployment recorded" defaultValues={{ ...pdef, environment: "STAGING", status: "SUCCESS", deployedAt: nowLocal() }} transform={(d) => ({ ...fix(d), deployedAt: new Date(d.deployedAt).toISOString() })}
                fields={[projField, { name: "environment", label: "Environment", type: "select", options: o(DEPLOY_ENVIRONMENTS), placeholder: false }, { name: "version", label: "Version", required: true }, { name: "releaseId", label: "Release", type: "select", options: relOpts }, { name: "status", label: "Result", type: "select", options: o(DEPLOY_STATUSES), placeholder: false }, { name: "deployedAt", label: "Deployed at", type: "datetime" }, { name: "commitRef", label: "Commit / tag" }, { name: "notes", label: "Notes", type: "textarea", rows: 2 }].filter(Boolean)} />
            </div>
          )}
          <div className="overflow-hidden rounded-lg border bg-white">
            <div className="border-b px-4 py-2 text-sm font-semibold">Releases</div>
            {data.releases.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No releases.</p> : (
              <Table><THead><TR><TH>Version</TH>{!projectId && <TH>Project</TH>}<TH>Status</TH><TH>Date</TH><TH>Bugs</TH><TH>Test runs</TH>{perms.manage && <TH />}</TR></THead>
                <TBody>{data.releases.map((r) => (
                  <TR key={r.id}><TD><span className="font-medium">{r.version}</span>{r.name && <span className="text-muted-foreground"> · {r.name}</span>}{r.notes && <div className="line-clamp-1 max-w-md text-xs text-muted-foreground">{r.notes}</div>}</TD>{!projectId && <TD className="text-sm">{r.project.name}</TD>}<TD><Badge tone={r.status === "RELEASED" ? "green" : r.status === "CANCELLED" ? "slate" : "blue"}>{RELEASE_STATUSES[r.status]}</Badge></TD><TD className="text-sm">{fmtDate(r.releaseDate)}</TD><TD>{r._count.bugs}</TD><TD>{r._count.executions}</TD>
                    {perms.manage && <TD><FormDialog trigger={<Button size="sm" variant="ghost">Edit</Button>} title={`Edit ${r.version}`} orgSlug={orgSlug} schema={v.releaseSchema} action={W.saveReleaseAction} successMessage="Release saved" defaultValues={{ ...r, releaseDate: r.releaseDate?.slice(0, 10) || "" }} transform={(d) => ({ ...d, id: r.id, projectId: r.projectId })}
                      fields={[{ name: "version", label: "Version", required: true }, { name: "name", label: "Name" }, { name: "status", label: "Status", type: "select", options: o(RELEASE_STATUSES), placeholder: false }, { name: "releaseDate", label: "Release date", type: "date" }, { name: "notes", label: "Release notes", type: "textarea", rows: 5 }]} /></TD>}
                  </TR>
                ))}</TBody></Table>
            )}
          </div>
          <div className="overflow-hidden rounded-lg border bg-white">
            <div className="border-b px-4 py-2 text-sm font-semibold">Deployment history</div>
            {data.deployments.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No deployments recorded.</p> : (
              <Table><THead><TR><TH>When</TH>{!projectId && <TH>Project</TH>}<TH>Environment</TH><TH>Version</TH><TH>Result</TH><TH>By</TH><TH>Notes</TH></TR></THead>
                <TBody>{data.deployments.map((d) => <TR key={d.id}><TD className="whitespace-nowrap text-sm">{fmtDateTime(d.deployedAt)}</TD>{!projectId && <TD className="text-sm">{d.project.name}</TD>}<TD><Badge tone={d.environment === "PRODUCTION" ? "purple" : "slate"}>{DEPLOY_ENVIRONMENTS[d.environment]}</Badge></TD><TD className="font-mono text-sm">{d.version}{d.commitRef && <div className="text-xs text-muted-foreground">{d.commitRef}</div>}</TD><TD><Badge tone={d.status === "SUCCESS" ? "green" : "red"}>{DEPLOY_STATUSES[d.status]}</Badge></TD><TD className="text-sm">{d.deployedBy}</TD><TD className="max-w-xs truncate text-sm text-muted-foreground">{d.notes}</TD></TR>)}</TBody></Table>
            )}
          </div>
        </div>
      )}

      {tab === "backlog" && (
        <div className="space-y-3">
          {perms.report && <div className="flex justify-end"><FormDialog trigger={<Button size="sm"><Plus /> Add item</Button>} title="Feature request / technical debt" orgSlug={orgSlug} schema={v.backlogSchema} action={W.saveBacklogAction} successMessage="Item saved" defaultValues={{ ...pdef, type: "FEATURE_REQUEST", priority: "MEDIUM", status: "OPEN" }} transform={fix}
            fields={[projField, { name: "type", label: "Type", type: "select", options: o(BACKLOG_TYPES), placeholder: false }, { name: "title", label: "Title", required: true, col: 2 }, { name: "priority", label: "Priority", type: "select", options: o(PRIORITIES), placeholder: false }, { name: "status", label: "Status", type: "select", options: o(BACKLOG_STATUSES), placeholder: false }, { name: "effort", label: "Effort estimate", placeholder: "e.g. 3 days, L" }, { name: "requestedBy", label: "Requested by" }, { name: "description", label: "Description", type: "textarea", rows: 3 }].filter(Boolean)} /></div>}
          <div className="overflow-hidden rounded-lg border bg-white">
            {data.backlog.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No feature requests or technical debt recorded.</p> : (
              <Table><THead><TR><TH>Item</TH>{!projectId && <TH>Project</TH>}<TH>Type</TH><TH>Priority</TH><TH>Status</TH><TH>Effort</TH>{perms.report && <TH />}</TR></THead>
                <TBody>{data.backlog.map((b) => (
                  <TR key={b.id}><TD><div className="font-medium">{b.title}</div>{b.requestedBy && <div className="text-xs text-muted-foreground">Requested by {b.requestedBy}</div>}</TD>{!projectId && <TD className="text-sm">{b.project.name}</TD>}<TD><Badge tone={b.type === "TECH_DEBT" ? "amber" : "indigo"}>{BACKLOG_TYPES[b.type]}</Badge></TD><TD><PriorityBadge priority={b.priority} /></TD><TD><Badge tone={b.status === "DONE" ? "green" : b.status === "DECLINED" ? "slate" : "blue"}>{BACKLOG_STATUSES[b.status]}</Badge></TD><TD className="text-sm">{b.effort || "—"}</TD>
                    {perms.report && <TD><FormDialog trigger={<Button size="sm" variant="ghost">Edit</Button>} title="Edit item" orgSlug={orgSlug} schema={v.backlogSchema} action={W.saveBacklogAction} successMessage="Item saved" defaultValues={b} transform={(d) => ({ ...d, id: b.id, projectId: b.projectId })}
                      fields={[{ name: "type", label: "Type", type: "select", options: o(BACKLOG_TYPES), placeholder: false }, { name: "title", label: "Title", required: true, col: 2 }, { name: "priority", label: "Priority", type: "select", options: o(PRIORITIES), placeholder: false }, { name: "status", label: "Status", type: "select", options: o(BACKLOG_STATUSES), placeholder: false }, { name: "effort", label: "Effort estimate" }, { name: "requestedBy", label: "Requested by" }, { name: "description", label: "Description", type: "textarea", rows: 3 }]} /></TD>}
                  </TR>
                ))}</TBody></Table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
