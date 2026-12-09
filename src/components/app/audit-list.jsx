import { fmtDateTime } from "@/lib/utils";
import { Avatar } from "@/components/ui/misc";

/** Read-only activity feed rendered from append-only audit entries. */
export function AuditList({ entries, users = {}, empty = "No activity recorded yet." }) {
  if (!entries.length) return <p className="py-4 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {entries.map((e) => {
        const actor = users[e.actorId] || e.actor;
        return (
          <li key={e.id} className="relative">
            <span className="absolute -left-[27px] top-0.5">{actor ? <Avatar name={actor.name} color={actor.avatarColor} size={14} className="ring-1" /> : <span className="block size-3 rounded-full bg-slate-300" />}</span>
            <div className="text-sm text-slate-800"><span className="font-medium">{actor?.name || "System"}</span> · {e.summary}</div>
            <div className="text-xs text-muted-foreground">{fmtDateTime(e.createdAt)} · <code className="text-[11px]">{e.action}</code></div>
          </li>
        );
      })}
    </ol>
  );
}
