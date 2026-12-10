"use client";
import { Plus, Pencil, Trash2, Eye, CircleCheck, TriangleAlert, OctagonAlert, Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, EmptyState } from "@/components/ui/misc";
import { FormDialog } from "@/components/forms/entity-form";
import { ConfirmAction } from "@/components/app/confirm";
import * as W from "@/server/actions/work";
import * as v from "@/lib/validation";
import { STATUS_UPDATE_STATES } from "@/lib/constants";
import { fmtDate, relTime } from "@/lib/utils";

export const STATE_STYLE = {
  ON_TRACK: { tone: "green", icon: CircleCheck, bar: "bg-emerald-500" },
  AT_RISK: { tone: "amber", icon: TriangleAlert, bar: "bg-amber-500" },
  OFF_TRACK: { tone: "red", icon: OctagonAlert, bar: "bg-red-500" },
};

export function StateBadge({ state }) {
  const s = STATE_STYLE[state];
  const Icon = s.icon;
  return <Badge tone={s.tone}><Icon className="size-3" />{STATUS_UPDATE_STATES[state]}</Badge>;
}

const fields = (portal) => [
  { name: "state", label: "Overall status", type: "select", options: Object.entries(STATUS_UPDATE_STATES).map(([value, label]) => ({ value, label })), placeholder: false, required: true },
  { name: "summary", label: "Summary", type: "textarea", rows: 3, required: true, col: 2, help: "Where the project stands, in a few sentences." },
  { name: "highlights", label: "Highlights", type: "textarea", rows: 3, help: "What was finished or went well." },
  { name: "blockers", label: "Blockers & risks", type: "textarea", rows: 3, help: "What is in the way and who can help." },
  { name: "nextSteps", label: "Next steps", type: "textarea", rows: 3, col: 2 },
  portal && { name: "sharedWithClient", label: "Share with the client in their portal", type: "checkbox", col: 2 },
].filter(Boolean);

function Section({ title, text }) {
  if (!text) return null;
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{text}</p>
    </div>
  );
}

/** One status update as a card. Used on the Updates tab, the overview and the client portal. */
export function StatusUpdateCard({ u, actions, compact }) {
  const s = STATE_STYLE[u.state];
  return (
    <article className="relative overflow-hidden rounded-xl border bg-white">
      <span className={`absolute inset-y-0 left-0 w-1 ${s.bar}`} aria-hidden />
      <div className="space-y-3 p-4 pl-5">
        <div className="flex flex-wrap items-center gap-2">
          <StateBadge state={u.state} />
          <span className="flex items-center gap-1.5 text-sm text-slate-600">
            {u.author && <Avatar name={u.author.name} color={u.author.avatarColor} size={20} />}
            {u.author?.name}
          </span>
          <time className="text-xs text-muted-foreground" dateTime={u.createdAt} title={fmtDate(u.createdAt)}>{relTime(u.createdAt)}</time>
          {u.sharedWithClient && actions !== undefined && <Badge tone="indigo"><Eye className="size-3" />Visible to client</Badge>}
          {actions && <div className="ml-auto flex gap-1">{actions}</div>}
        </div>
        <p className={`whitespace-pre-wrap text-slate-800 ${compact ? "line-clamp-3 text-sm" : ""}`}>{u.summary}</p>
        {!compact && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Section title="Highlights" text={u.highlights} />
            <Section title="Blockers & risks" text={u.blockers} />
            <div className="sm:col-span-2"><Section title="Next steps" text={u.nextSteps} /></div>
          </div>
        )}
      </div>
    </article>
  );
}

export function StatusUpdates({ updates, orgSlug, projectId, canPost, portalEnabled, staleDays }) {
  const form = (u) => ({
    orgSlug,
    schema: v.statusUpdateSchema,
    action: W.saveStatusUpdateAction,
    successMessage: u ? "Update saved" : "Update posted",
    fields: fields(portalEnabled),
    wide: true,
    defaultValues: u ? { ...u, projectId, highlights: u.highlights || "", blockers: u.blockers || "", nextSteps: u.nextSteps || "" } : { projectId, state: updates[0]?.state || "ON_TRACK", sharedWithClient: false },
    transform: (d) => ({ ...d, projectId, ...(u ? { id: u.id } : {}) }),
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Written check-ins from the project lead: where things stand, what is blocking, what comes next. Members are notified of each new update.
        </p>
        {canPost && <FormDialog trigger={<Button size="sm"><Plus /> Post update</Button>} title="Post a status update" {...form(null)} />}
      </div>
      {canPost && staleDays !== null && staleDays >= 7 && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">The last update was {staleDays} days ago. A weekly update keeps the team and stakeholders aligned.</p>
      )}
      {updates.length === 0 ? (
        <EmptyState icon={Megaphone} title="No status updates yet" description={canPost ? "Post the first update to give the team a shared picture of where the project stands." : "The project lead hasn't posted an update yet."} />
      ) : (
        <ol className="space-y-3">
          {updates.map((u) => (
            <li key={u.id}>
              <StatusUpdateCard
                u={u}
                actions={canPost ? (
                  <>
                    <FormDialog trigger={<Button size="icon" variant="ghost" aria-label="Edit update"><Pencil /></Button>} title="Edit status update" {...form(u)} />
                    <ConfirmAction trigger={<Button size="icon" variant="ghost" aria-label="Delete update"><Trash2 /></Button>} title="Delete this update?" description="It disappears from the project and the client portal. The audit log keeps a record." destructive confirmLabel="Delete" action={W.deleteStatusUpdateAction} orgSlug={orgSlug} input={u.id} success="Update deleted" />
                  </>
                ) : null}
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
