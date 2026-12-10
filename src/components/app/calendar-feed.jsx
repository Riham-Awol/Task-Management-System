"use client";
import { useState } from "react";
import { CalendarSync, Copy, Check, RefreshCw, Power } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmAction } from "@/components/app/confirm";
import { useAction } from "./use-action";
import * as W from "@/server/actions/work";
import { fmtDate, relTime } from "@/lib/utils";

/** Create, replace or turn off the member's secret calendar subscription URL. */
export function CalendarFeedCard({ orgSlug, status }) {
  const { run, pending } = useAction();
  const [url, setUrl] = useState(null);
  const [copied, setCopied] = useState(false);

  const create = () => run(W.rotateCalendarFeedAction, orgSlug, null, { onSuccess: (d) => setUrl(d.url) });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it manually.");
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">Subscribe in Google Calendar, Outlook or Apple Calendar to see your due tasks, milestones, meetings and time off. It refreshes on its own; how often depends on your calendar app (Google can take several hours).</p>
      {url ? (
        <div className="space-y-2">
          <label htmlFor="cal-url" className="text-xs font-medium text-slate-700">Your private calendar link (shown once — copy it now)</label>
          <div className="flex gap-2">
            <Input id="cal-url" readOnly value={url} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
            <Button type="button" size="icon" variant="outline" onClick={copy} aria-label="Copy link">{copied ? <Check /> : <Copy />}</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline"><a href={url.replace(/^https?:/, "webcal:")}><CalendarSync /> Open in calendar app</a></Button>
          </div>
          <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
            <li>Google Calendar: Other calendars → + → From URL</li>
            <li>Outlook: Add calendar → Subscribe from web</li>
            <li>Apple Calendar: File → New Calendar Subscription</li>
          </ul>
          <p className="text-xs text-amber-700">Anyone with this link can see these events. Don't share it; replace it if it leaks.</p>
        </div>
      ) : status ? (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Calendar link active since {fmtDate(status.createdAt)} · {status.lastUsedAt ? `last synced ${relTime(status.lastUsedAt)}` : "not synced yet"}. For security the link is only shown when it is created.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {!status && !url ? (
          <Button size="sm" onClick={create} disabled={pending}><CalendarSync /> Create calendar link</Button>
        ) : (
          <>
            <ConfirmAction
              trigger={<Button size="sm" variant="outline" disabled={pending}><RefreshCw /> Get a new link</Button>}
              title="Replace your calendar link?"
              description="The current link stops working right away. You'll need to subscribe again with the new link."
              confirmLabel="Replace link"
              action={W.rotateCalendarFeedAction}
              orgSlug={orgSlug}
              input={null}
              success="New calendar link created"
              onSuccess={(d) => setUrl(d.url)}
            />
            <ConfirmAction
              trigger={<Button size="sm" variant="ghost" disabled={pending}><Power /> Turn off</Button>}
              title="Turn off your calendar feed?"
              description="The link stops working and the events disappear from calendars subscribed to it at their next refresh."
              destructive
              confirmLabel="Turn off"
              action={W.revokeCalendarFeedAction}
              orgSlug={orgSlug}
              input={null}
              success="Calendar feed turned off"
              onSuccess={() => setUrl(null)}
            />
          </>
        )}
      </div>
    </div>
  );
}
