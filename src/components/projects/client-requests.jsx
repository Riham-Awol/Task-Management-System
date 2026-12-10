"use client";
import Link from "next/link";
import { Plus, MessageSquareReply, ListPlus, GitPullRequestArrow, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/misc";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";
import { CLIENT_REQUEST_KINDS, CLIENT_REQUEST_STATUSES } from "@/lib/constants";
import { fmtDate } from "@/lib/utils";

const STATUS_TONE = { OPEN: "amber", IN_PROGRESS: "blue", DONE: "green", DECLINED: "slate" };
const KIND_SHORT = { CHANGE: "Change", QUESTION: "Question", ISSUE: "Issue" };
const options = (o) => Object.entries(o).map(([value, label]) => ({ value, label }));

export function RequestStatus({ status }) {
  return <Badge tone={STATUS_TONE[status]}>{CLIENT_REQUEST_STATUSES[status]}</Badge>;
}

function RequestBody({ r }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={r.kind === "ISSUE" ? "red" : r.kind === "CHANGE" ? "purple" : "indigo"}>{KIND_SHORT[r.kind]}</Badge>
        <span className="font-medium text-slate-800">{r.title}</span>
        <RequestStatus status={r.status} />
      </div>
      <div className="mt-0.5 text-xs text-muted-foreground">{r.author.name} · {fmtDate(r.createdAt)}</div>
      {r.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{r.description}</p>}
      {r.reply && <div className="mt-2 rounded-md border-l-2 border-primary bg-slate-50 px-3 py-2 text-sm"><div className="text-xs font-medium text-slate-500">Reply from the team · {fmtDate(r.repliedAt)}</div><p className="whitespace-pre-wrap text-slate-700">{r.reply}</p></div>}
    </>
  );
}

/** Team side: every request on the project, with reply and convert actions for leads. */
export function ClientRequestInbox({ requests, orgSlug, canHandle, portalEnabled }) {
  if (!requests.length) {
    return <EmptyState icon={Inbox} title="No client requests yet" description={portalEnabled ? "Client portal users can raise changes, questions and problems from their project page. They appear here." : "Turn on the client portal for this project so the client can send requests."} />;
  }
  return (
    <ul className="space-y-3">
      {requests.map((r) => (
        <li key={r.id} className="rounded-lg border bg-white p-4">
          <RequestBody r={r} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {r.taskId && <Link href={`/o/${orgSlug}/tasks/${r.taskId}`} className="text-xs font-medium text-primary hover:underline">Open the task</Link>}
            {r.changeRequestId && <Link href="changes" className="text-xs font-medium text-primary hover:underline">See the change request</Link>}
            {canHandle && (
              <>
                <FormDialog
                  trigger={<Button size="sm" variant="outline"><MessageSquareReply /> Reply</Button>}
                  title={`Reply: ${r.title}`}
                  description="The client sees the status and your reply in their portal and is notified."
                  orgSlug={orgSlug}
                  schema={v.clientRequestReplySchema}
                  action={W.replyClientRequestAction}
                  successMessage="Reply sent"
                  submitLabel="Send"
                  fields={[
                    { name: "status", label: "Status", type: "select", options: options(CLIENT_REQUEST_STATUSES), placeholder: false, required: true, col: 2 },
                    { name: "reply", label: "Reply to the client", type: "textarea", rows: 4, help: "Required when declining." },
                  ]}
                  defaultValues={{ requestId: r.id, status: r.status === "OPEN" ? "IN_PROGRESS" : r.status, reply: r.reply || "" }}
                />
                {!r.taskId && !r.changeRequestId && !["DONE", "DECLINED"].includes(r.status) && (
                  <>
                    <ConfirmAction trigger={<Button size="sm" variant="outline"><ListPlus /> Make a task</Button>} title="Create a task from this request?" description="A task is created in this project with the client's text. When the task is done, the request is marked done and the client is told." confirmLabel="Create task" action={W.clientRequestToTaskAction} orgSlug={orgSlug} input={r.id} success="Task created" />
                    {r.kind === "CHANGE" && <ConfirmAction trigger={<Button size="sm" variant="outline"><GitPullRequestArrow /> Make a change request</Button>} title="Create a change request?" description="Use this when the change affects cost or schedule. The client sees that it is under review." confirmLabel="Create change request" action={W.clientRequestToChangeAction} orgSlug={orgSlug} input={r.id} success="Change request created" />}
                  </>
                )}
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Portal side: raise a request and follow its status. */
export function PortalRequests({ requests, orgSlug, projectId }) {
  return (
    <div className="space-y-4">
      <FormDialog
        trigger={<Button size="sm"><Plus /> New request</Button>}
        title="Send a request to the project team"
        description="Ask for a change, ask a question or report a problem. You'll see the team's reply here."
        orgSlug={orgSlug}
        schema={v.clientRequestSchema}
        action={W.submitClientRequestAction}
        successMessage="Request sent to the team"
        submitLabel="Send request"
        fields={[
          { name: "kind", label: "What is it?", type: "select", options: options(CLIENT_REQUEST_KINDS), placeholder: false, required: true, col: 2 },
          { name: "title", label: "Short summary", required: true, col: 2 },
          { name: "description", label: "Details", type: "textarea", rows: 5, placeholder: "What you need, where you saw it, and anything that helps us understand." },
        ]}
        defaultValues={{ projectId, kind: "CHANGE", title: "", description: "" }}
      />
      {requests.length === 0 ? <p className="text-sm text-muted-foreground">You haven't sent any requests for this project yet.</p> : (
        <ul className="space-y-3">{requests.map((r) => <li key={r.id} className="rounded-lg border p-3"><RequestBody r={r} /></li>)}</ul>
      )}
    </div>
  );
}
