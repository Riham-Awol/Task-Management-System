"use client";
import { useState } from "react";
import { Loader2, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { ActionButton } from "@/components/app/confirm";
import { useAction } from "@/components/app/use-action";
import { markNotificationsReadAction, updateNotificationPrefsAction } from "@/server/actions/org";

export function MarkAllRead({ orgSlug }) {
  return <ActionButton size="sm" variant="outline" action={markNotificationsReadAction} orgSlug={orgSlug} input={undefined} success="All marked as read"><CheckCheck /> Mark all read</ActionButton>;
}

export function PrefsForm({ orgSlug, prefs, types, emailAvailable }) {
  const [state, setState] = useState(() => Object.fromEntries(Object.keys(types).map((k) => [k, { inApp: prefs[k]?.inApp !== false, email: prefs[k]?.email === true }])));
  const { run, pending } = useAction();
  const set = (k, f) => setState((s) => ({ ...s, [k]: { ...s[k], [f]: !s[k][f] } }));
  return (
    <div>
      <table className="w-full text-sm">
        <thead><tr className="text-xs text-muted-foreground"><th className="pb-2 text-left font-medium">Event</th><th className="pb-2 font-medium">In-app</th><th className="pb-2 font-medium">Email</th></tr></thead>
        <tbody>{Object.entries(types).map(([k, label]) => (
          <tr key={k}><td className="py-1.5 pr-2">{label}</td><td className="text-center"><Checkbox checked={state[k].inApp} onChange={() => set(k, "inApp")} aria-label={`${label} in-app`} /></td><td className="text-center"><Checkbox checked={state[k].email} disabled={!emailAvailable} onChange={() => set(k, "email")} aria-label={`${label} email`} /></td></tr>
        ))}</tbody>
      </table>
      {!emailAvailable && <p className="mt-2 text-xs text-muted-foreground">Email delivery is not configured on this server (optional SMTP integration is disabled).</p>}
      <Button className="mt-3 w-full" size="sm" disabled={pending} onClick={() => run(updateNotificationPrefsAction, orgSlug, state, { success: "Preferences saved" })}>{pending && <Loader2 className="animate-spin" />}Save preferences</Button>
    </div>
  );
}
