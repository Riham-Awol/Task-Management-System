"use client";
import { useState } from "react";
import { Loader2, Lock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { useAction } from "@/components/app/use-action";
import { ConfirmAction } from "@/components/app/confirm";
import { addCommentAction, deleteCommentAction } from "@/server/actions/tasks";
import { relTime } from "@/lib/utils";

function renderBody(body) {
  return body.split(/(@[\w.\-]+)/g).map((part, i) => (part.startsWith("@") ? <span key={i} className="rounded bg-indigo-50 px-0.5 font-medium text-indigo-700">{part}</span> : part));
}

/**
 * Comment thread + composer. target: { taskId } | { projectId } | { bugId }.
 * Staff can choose internal (hidden from client portal) or client-visible.
 */
export function CommentThread({ comments, target, orgSlug, currentUserId, canModerate, isClient, allowClientVisible, placeholder = "Write a comment… use @name to mention a teammate" }) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(true);
  const { run, pending } = useAction();
  const submit = async () => {
    if (!body.trim()) return;
    const res = await run(addCommentAction, orgSlug, { ...target, body, isInternal: isClient ? false : internal }, { success: "Comment posted" });
    if (res?.ok) setBody("");
  };
  return (
    <div className="space-y-4">
      {comments.length === 0 && <p className="text-sm text-muted-foreground">No comments yet. Start the conversation.</p>}
      <ul className="space-y-4">
        {comments.map((c) => (
          <li key={c.id} className="flex gap-3">
            <Avatar name={c.author.name} color={c.author.avatarColor} size={30} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900">{c.author.name}</span>
                <span className="text-muted-foreground">{relTime(c.createdAt)}</span>
                {!isClient && c.isInternal && <Badge tone="slate"><Lock className="size-3" />Internal</Badge>}
                {!isClient && !c.isInternal && <Badge tone="indigo">Visible to client</Badge>}
                {(c.authorId === currentUserId || canModerate) && !isClient && (
                  <ConfirmAction trigger={<button className="ml-auto text-muted-foreground hover:text-red-600" aria-label="Delete comment"><Trash2 className="size-3.5" /></button>} title="Delete comment?" destructive confirmLabel="Delete" action={deleteCommentAction} orgSlug={orgSlug} buildInput={() => c.id} success="Comment deleted" />
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800">{renderBody(c.body)}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="rounded-lg border bg-white p-2">
        <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} className="border-0 shadow-none focus-visible:ring-0" onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && submit()} />
        <div className="flex items-center justify-between gap-2 pt-1">
          {!isClient && allowClientVisible ? (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={!internal} onChange={(e) => setInternal(!e.target.checked)} /> Visible to client</label>
          ) : <span />}
          <Button size="sm" onClick={submit} disabled={pending || !body.trim()}>{pending && <Loader2 className="animate-spin" />} Post</Button>
        </div>
      </div>
    </div>
  );
}
