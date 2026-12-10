"use client";
import { useState } from "react";
import { Star, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea, Label } from "@/components/ui/input";
import { useAction } from "@/components/app/use-action";
import { submitFeedbackAction } from "@/server/actions/work";
import { cn } from "@/lib/utils";

const WORDS = ["", "Very unhappy", "Unhappy", "Okay", "Happy", "Very happy"];
const day = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** "How are we doing?" — a 1–5 rating with an optional comment, at most one per 30 days (editable meanwhile). */
export function FeedbackCard({ projectId, orgSlug, mine }) {
  const current = mine?.current ? mine : null;
  const [rating, setRating] = useState(current?.rating || 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(current?.comment || "");
  const { run, pending } = useAction();
  const shown = hover || rating;
  const submit = (e) => {
    e.preventDefault();
    run(submitFeedbackAction, orgSlug, { projectId, rating, comment }, { success: current ? "Rating updated — thank you" : "Thank you for your feedback" });
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <div role="radiogroup" aria-label="Your rating" className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} of 5: ${WORDS[n]}`} onClick={() => setRating(n)} onMouseEnter={() => setHover(n)} className="rounded p-0.5 focus-visible:outline-2 focus-visible:outline-primary">
            <Star className={cn("size-7 transition", n <= shown ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
          </button>
        ))}
        <span className="ml-2 text-sm text-muted-foreground" aria-live="polite">{WORDS[shown]}</span>
      </div>
      <div>
        <Label htmlFor="fb-comment" className="text-xs">What's going well, or what should we change? (optional)</Label>
        <Textarea id="fb-comment" rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} className="mt-1" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {current ? `You rated ${current.rating}/5 on ${day(current.createdAt)}. You can change it until ${day(current.editableUntil)}.` : mine ? `Your last rating was ${mine.rating}/5 on ${day(mine.createdAt)}.` : "Your project manager sees your rating and comment."}
        </p>
        <Button type="submit" size="sm" disabled={!rating || pending}>{pending && <Loader2 className="animate-spin" />}{current ? "Update rating" : "Send rating"}</Button>
      </div>
    </form>
  );
}
