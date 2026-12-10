"use client";
import { useState } from "react";
import Link from "next/link";
import { ThumbsUp, Trash2, ListPlus, Plus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/misc";
import { ConfirmAction } from "@/components/app/confirm";
import { useAction } from "@/components/app/use-action";
import * as W from "@/server/actions/work";
import { RETRO_COLUMNS } from "@/lib/constants";
import { cn } from "@/lib/utils";

const COLUMN_STYLE = { WENT_WELL: "border-t-emerald-500", IMPROVE: "border-t-amber-500", IDEA: "border-t-sky-500" };
const HINT = { WENT_WELL: "What worked that we should keep doing?", IMPROVE: "What slowed us down or caused rework?", IDEA: "What should we try next time?" };

function AddCard({ column, projectId, orgSlug }) {
  const [text, setText] = useState("");
  const { run, pending } = useAction();
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const r = await run(W.addRetroItemAction, orgSlug, { projectId, column, text });
    if (r?.ok) setText("");
  };
  return (
    <form onSubmit={submit} className="space-y-2">
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={500} placeholder={HINT[column]} aria-label={`Add to ${RETRO_COLUMNS[column]}`} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e); }} />
      <Button size="sm" variant="outline" disabled={pending || !text.trim()} className="w-full">{pending ? <Loader2 className="animate-spin" /> : <Plus />} Add card</Button>
    </form>
  );
}

function Card({ c, orgSlug }) {
  const { run, pending } = useAction();
  return (
    <li className="rounded-lg border bg-white p-3 shadow-xs">
      <p className="whitespace-pre-wrap text-sm text-slate-800">{c.text}</p>
      <div className="mt-2 flex items-center gap-2">
        <Avatar name={c.author.name} color={c.author.avatarColor} size={20} />
        <span className="truncate text-xs text-muted-foreground">{c.author.name}</span>
        <span className="ml-auto flex items-center gap-1">
          {c.taskId && <Link href={`/o/${orgSlug}/tasks/${c.taskId}`} className="text-xs font-medium text-primary hover:underline">Task</Link>}
          {c.canConvert && <ConfirmAction trigger={<button type="button" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Turn into a task" title="Turn into a task"><ListPlus className="size-4" /></button>} title="Turn this card into a task?" description="A task is created in this project with the card's text, labelled “retro”." confirmLabel="Create task" action={W.retroItemToTaskAction} orgSlug={orgSlug} input={c.id} success="Task created" />}
          {c.canDelete && <ConfirmAction trigger={<button type="button" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Delete card"><Trash2 className="size-3.5" /></button>} title="Delete this card?" destructive confirmLabel="Delete" action={W.deleteRetroItemAction} orgSlug={orgSlug} input={c.id} success="Card deleted" />}
          <button type="button" disabled={pending} onClick={() => run(W.toggleRetroVoteAction, orgSlug, c.id)} aria-pressed={c.voted} aria-label={`${c.voted ? "Remove your vote" : "Vote"} (${c.votes} vote${c.votes === 1 ? "" : "s"})`} className={cn("flex h-7 items-center gap-1 rounded-full border px-2 text-xs font-medium tabular-nums transition", c.voted ? "border-primary bg-primary/10 text-primary" : "text-slate-600 hover:bg-muted")}>
            <ThumbsUp className="size-3.5" />{c.votes}
          </button>
        </span>
      </div>
    </li>
  );
}

/** Three-column retrospective board; cards sorted by votes. */
export function RetroBoard({ board, projectId, orgSlug }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {Object.entries(RETRO_COLUMNS).map(([col, label]) => (
        <section key={col} aria-label={label} className={cn("rounded-xl border border-t-4 bg-slate-50/70 p-3", COLUMN_STYLE[col])}>
          <h2 className="mb-3 flex items-center justify-between text-sm font-semibold text-slate-800">{label}<span className="rounded-full bg-white px-2 text-xs font-medium text-muted-foreground">{board[col].length}</span></h2>
          <AddCard column={col} projectId={projectId} orgSlug={orgSlug} />
          <ul className="mt-3 space-y-2">{board[col].map((c) => <Card key={c.id} c={c} orgSlug={orgSlug} />)}</ul>
        </section>
      ))}
    </div>
  );
}
