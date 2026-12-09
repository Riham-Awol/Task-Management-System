"use client";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Send, Sparkles, FlaskConical } from "lucide-react";
import { FormDialog, EntityForm } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import { useAction } from "@/components/app/use-action";
import * as A from "@/server/actions/platform";

function OneTimeSecret({ title, value, note, onClose }) {
  return (
    <Alert tone="amber" title={title} className="space-y-2">
      <p>{note}</p>
      <code data-testid="one-time-secret" className="block break-all rounded border bg-white px-2 py-1 font-mono text-xs text-slate-900">{value}</code>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => toast.success("Copied"))}>Copy</Button>
        <Button size="sm" type="button" onClick={onClose}>Done</Button>
      </div>
    </Alert>
  );
}

// ───────── API keys ─────────
export function CreateApiKey({ orgSlug }) {
  const [key, setKey] = useState(null);
  return (
    <div className="space-y-3">
      {key && <OneTimeSecret title="Copy your API key now" value={key} note="It is shown only once. Store it in your secret manager; it cannot be recovered, only revoked." onClose={() => setKey(null)} />}
      <FormDialog
        trigger={<Button size="sm"><Plus /> New API key</Button>}
        title="New API key"
        description="Read-only. The key acts with your permissions and data scope, and stops working if you leave or lose access."
        orgSlug={orgSlug}
        action={A.createApiKeyAction}
        defaultValues={{ name: "", expiresInDays: "90" }}
        fields={[{ name: "name", label: "Name", required: true, placeholder: "BI dashboard", col: 2 }, { name: "expiresInDays", label: "Expires after (days)", type: "number", help: "Leave empty for no expiry (not recommended)." }]}
        submitLabel="Create key"
        successMessage="API key created"
        onSuccess={(d) => setKey(d.key)}
      />
    </div>
  );
}

// ───────── Webhooks ─────────
export function WebhookDialog({ orgSlug, events, hook, trigger }) {
  const [secret, setSecret] = useState(null);
  return (
    <>
      {secret && <OneTimeSecret title="Copy the signing secret now" value={secret} note="Use it to verify the x-costiq-signature header (HMAC-SHA256 of `timestamp.body`). It is shown only once." onClose={() => setSecret(null)} />}
      <FormDialog
        trigger={trigger}
        title={hook ? "Edit webhook" : "New webhook"}
        description="CostIQ sends a signed POST to this https URL when the chosen events happen. Failed deliveries are retried with backoff."
        orgSlug={orgSlug}
        action={A.saveWebhookAction}
        defaultValues={hook ? { id: hook.id, name: hook.name, url: hook.url, events: hook.events, enabled: hook.enabled } : { name: "", url: "https://", events: [], enabled: true }}
        fields={[
          { name: "name", label: "Name", required: true, col: 2 },
          { name: "url", label: "Endpoint URL", required: true, col: 2, placeholder: "https://example.com/hooks/costiq" },
          { name: "events", label: "Events", type: "multiselect", options: Object.entries(events).map(([value, label]) => ({ value, label: `${value} — ${label}` })) },
          { name: "enabled", label: "Enabled", type: "checkbox" },
        ]}
        successMessage="Webhook saved"
        onSuccess={(d) => d?.secret && setSecret(d.secret)}
      />
    </>
  );
}

export function TestWebhook({ orgSlug, id }) {
  const { run, pending } = useAction();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={async () => {
      const r = await run(A.testWebhookAction, orgSlug, id, { success: null });
      if (r?.ok) r.data.ok ? toast.success(`Delivered (HTTP ${r.data.responseCode})`) : toast.error(`Delivery failed: ${r.data.error || `HTTP ${r.data.responseCode}`}`);
    }}><Send /> Send test</Button>
  );
}

// ───────── Automation rules ─────────
const ruleTransform = (raw) => ({
  id: raw.id || null,
  name: raw.name,
  enabled: !!raw.enabled,
  conditions: { findingTypes: raw.findingTypes || [], minImpact: raw.minImpact, minConfidence: raw.minConfidence || "LOW", departmentId: raw.departmentId || null },
  actions: { notifyRoleKeys: raw.notifyRoleKeys || [], notifyUserIds: raw.notifyUserIds || [], createOpportunity: !!raw.createOpportunity, opportunityOwnerId: raw.opportunityOwnerId || null, sendWebhook: !!raw.sendWebhook },
});

export function RuleDialog({ orgSlug, opts, rule, trigger }) {
  const c = rule?.conditions || {}, a = rule?.actions || {};
  return (
    <FormDialog
      wide
      trigger={trigger}
      title={rule ? "Edit automation rule" : "New automation rule"}
      description="Runs when leakage detection finds a NEW finding that matches. Actions are limited to notifications, a draft opportunity (still needs approval) and a webhook."
      orgSlug={orgSlug}
      action={A.saveRuleAction}
      transform={ruleTransform}
      defaultValues={{ id: rule?.id || "", name: rule?.name || "", enabled: rule?.enabled ?? true, findingTypes: c.findingTypes || [], minImpact: c.minImpact ?? "", minConfidence: c.minConfidence || "LOW", departmentId: c.departmentId || "", notifyRoleKeys: a.notifyRoleKeys || [], notifyUserIds: a.notifyUserIds || [], createOpportunity: !!a.createOpportunity, opportunityOwnerId: a.opportunityOwnerId || "", sendWebhook: !!a.sendWebhook }}
      fields={[
        { name: "name", label: "Rule name", required: true, col: 2 },
        { name: "findingTypes", label: "Finding types (none selected = any)", type: "multiselect", options: opts.findingTypes },
        { name: "minConfidence", label: "Minimum confidence", type: "select", placeholder: false, options: [{ value: "LOW", label: "Low" }, { value: "MEDIUM", label: "Medium" }, { value: "HIGH", label: "High" }] },
        { name: "minImpact", label: `Minimum estimated annual impact (${opts.currency})`, type: "number", help: "Findings with unknown impact never pass this test." },
        { name: "departmentId", label: "Only this department", type: "select", placeholder: "Any department", options: opts.departments },
        { name: "notifyRoleKeys", label: "Notify everyone with these roles", type: "multiselect", options: opts.roles },
        { name: "notifyUserIds", label: "Notify these people", type: "multiselect", options: opts.members },
        { name: "createOpportunity", label: "Open a draft savings opportunity (status New)", type: "checkbox", help: "Uses your permissions. Someone must still review and approve it." },
        { name: "opportunityOwnerId", label: "Owner of the draft opportunity", type: "select", placeholder: "Unassigned", options: opts.members, hidden: (v) => !v.createOpportunity },
        { name: "sendWebhook", label: "Send an automation.fired webhook", type: "checkbox" },
        { name: "enabled", label: "Enabled", type: "checkbox" },
      ]}
      successMessage="Rule saved"
    />
  );
}

export function PreviewRule({ orgSlug, conditions }) {
  const { run, pending } = useAction();
  const [res, setRes] = useState(null);
  return (
    <span>
      <Button size="sm" variant="ghost" disabled={pending} onClick={async () => { const r = await run(A.previewRuleAction, orgSlug, { conditions }, { success: null, refresh: false }); if (r?.ok) setRes(r.data); }}><FlaskConical /> Dry run</Button>
      {res && <span className="text-xs text-muted-foreground" data-testid="rule-preview">Would match {res.matched} of {res.total} open finding(s). No actions were taken.</span>}
    </span>
  );
}

// ───────── Scheduled reports ─────────
export function ScheduleDialog({ orgSlug, opts, schedule, trigger }) {
  const s = schedule;
  return (
    <FormDialog
      wide
      trigger={trigger}
      title={s ? "Edit scheduled report" : "Schedule a report"}
      description="Each recipient gets the report generated with their own permissions and department scope. Times are UTC."
      orgSlug={orgSlug}
      action={A.saveScheduleAction}
      transform={(r) => ({ ...r, id: r.id || null, enabled: !!r.enabled, recipientIds: r.recipientIds?.length ? r.recipientIds : [] })}
      defaultValues={s ? { id: s.id, name: s.name, reportKey: s.reportKey, format: s.format, frequency: s.frequency, dayOfWeek: s.dayOfWeek ?? "1", dayOfMonth: s.dayOfMonth ?? "1", hourUtc: s.hourUtc, recipientIds: s.recipientIds, enabled: s.enabled } : { id: "", name: "", reportKey: opts.reports[0]?.value || "", format: "xlsx", frequency: "WEEKLY", dayOfWeek: "1", dayOfMonth: "1", hourUtc: "6", recipientIds: [opts.me], enabled: true }}
      fields={[
        { name: "name", label: "Name", required: true, col: 2, placeholder: "Monday cost summary" },
        { name: "reportKey", label: "Report", type: "select", placeholder: false, options: opts.reports, col: 2 },
        { name: "frequency", label: "Frequency", type: "select", placeholder: false, options: [{ value: "DAILY", label: "Daily" }, { value: "WEEKLY", label: "Weekly" }, { value: "MONTHLY", label: "Monthly" }] },
        { name: "dayOfWeek", label: "Day of week", type: "select", placeholder: false, options: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => ({ value: String(i), label: d })), hidden: (v) => v.frequency !== "WEEKLY" },
        { name: "dayOfMonth", label: "Day of month", type: "number", min: 1, max: 31, help: "31 = last day of the month", hidden: (v) => v.frequency !== "MONTHLY" },
        { name: "hourUtc", label: "Hour (UTC)", type: "number", min: 0, max: 23 },
        { name: "format", label: "Format", type: "select", placeholder: false, options: [{ value: "xlsx", label: "Excel" }, { value: "csv", label: "CSV" }, { value: "pdf", label: "PDF" }] },
        { name: "recipientIds", label: opts.canSendToOthers ? "Recipients" : "Recipients (only yourself without automation rights)", type: "multiselect", options: opts.canSendToOthers ? opts.members : opts.members.filter((m) => m.value === opts.me) },
        { name: "enabled", label: "Enabled", type: "checkbox" },
      ]}
      successMessage="Schedule saved"
    />
  );
}

export function RunScheduleNow({ orgSlug, id }) {
  const { run, pending } = useAction();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={async () => {
      const r = await run(A.runScheduleNowAction, orgSlug, id, { success: null });
      if (r?.ok) toast.success(`Delivered to ${r.data.delivered} recipient(s)${r.data.skipped.length ? `; skipped ${r.data.skipped.length}` : ""}`);
    }}>Run now</Button>
  );
}

// ───────── Assistant ─────────
function Answer({ a, currency }) {
  const fmt = (f) => (f.kind === "money" ? `${currency} ${Number(f.value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : f.value);
  return (
    <div className="space-y-3 rounded-lg border bg-white p-4 text-sm" data-testid="assistant-answer" data-intent={a.intent}>
      {a.summary && <p className="whitespace-pre-line">{a.summary}</p>}
      <p className={a.summary ? "text-muted-foreground" : ""}>{a.text}</p>
      {a.figures?.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-3">
          {a.figures.map((f) => (
            <div key={f.label} className="rounded-md border px-3 py-2">
              <p className="text-xs text-muted-foreground">{f.label} {f.estimate && <Badge tone="amber">Estimate</Badge>}</p>
              <p className="font-semibold tabular-nums">{fmt(f)}</p>
            </div>
          ))}
        </div>
      )}
      {a.items?.length > 0 && (
        <ul className="divide-y rounded-md border">
          {a.items.map((i, k) => (
            <li key={k} className="flex justify-between gap-3 px-3 py-1.5">
              {i.href ? <Link href={i.href} className="text-primary hover:underline">{i.label}</Link> : <span>{i.label}</span>}
              {i.value && <span className="whitespace-nowrap tabular-nums text-muted-foreground">{i.value}</span>}
            </li>
          ))}
        </ul>
      )}
      {a.evidence?.length > 0 && <p className="text-xs">Evidence: {a.evidence.map((e, k) => <span key={k}>{k > 0 && " · "}<Link href={e.href} className="text-primary underline">{e.label}</Link></span>)}</p>}
      {a.caveats?.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{a.caveats.map((c, k) => <li key={k}>{c}</li>)}</ul>}
      <p className="text-[11px] text-muted-foreground">Answered by {a.provider === "built-in" ? "the built-in engine" : `${a.provider} (wording only; figures and links come from your records)`} · {a.intentLabel}</p>
    </div>
  );
}

export function AssistantChat({ orgSlug, currency, examples }) {
  const [answers, setAnswers] = useState([]);
  const [key, setKey] = useState(0);
  const ask = (question) => A.askAssistantAction(orgSlug, { question });
  return (
    <div className="space-y-4">
      <EntityForm
        key={key}
        orgSlug={orgSlug}
        action={A.askAssistantAction}
        defaultValues={{ question: "" }}
        fields={[{ name: "question", label: "Ask about your costs", col: 2, placeholder: "How much did we spend last month?" }]}
        submitLabel={<><Sparkles className="size-4" /> Ask</>}
        successMessage={null}
        onSuccess={(d, form) => { setAnswers((x) => [{ q: form.getValues("question"), a: d }, ...x]); setKey((k) => k + 1); }}
      />
      <div className="flex flex-wrap gap-2">
        {examples.map((q) => (
          <button key={q} type="button" className="rounded-full border bg-white px-3 py-1 text-xs hover:bg-muted" onClick={async () => { const r = await ask(q); if (r?.ok) setAnswers((x) => [{ q, a: r.data }, ...x]); else toast.error(r?.error || "Failed"); }}>{q}</button>
        ))}
      </div>
      {answers.map((x, i) => (
        <div key={answers.length - i} className="space-y-1">
          <p className="text-sm font-medium">{x.q}</p>
          <Answer a={x.a} currency={currency} />
        </div>
      ))}
    </div>
  );
}
