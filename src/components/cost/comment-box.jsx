"use client";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/app/use-action";
import { commentOpportunityAction } from "@/server/actions/cost";

export function CommentBox({ orgSlug, id }) {
  const [text, setText] = useState("");
  const { run, pending } = useAction();
  return (
    <div className="mt-4 flex items-end gap-2">
      <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note to the history" aria-label="Comment" />
      <Button size="sm" disabled={pending || !text.trim()} onClick={async () => { const r = await run(commentOpportunityAction, orgSlug, { id, comment: text }, { success: "Added" }); if (r?.ok) setText(""); }}>{pending && <Loader2 className="animate-spin" />}Add</Button>
    </div>
  );
}
