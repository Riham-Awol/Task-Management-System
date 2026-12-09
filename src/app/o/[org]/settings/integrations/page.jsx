import { Pencil, Trash2 } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { Forbidden } from "@/components/app/forbidden";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/app/confirm";
import { CreateApiKey, WebhookDialog, TestWebhook } from "@/components/platform/forms";
import { listApiKeys } from "@/server/platform/api-keys";
import { listWebhooks, WEBHOOK_EVENTS } from "@/server/platform/webhooks";
import { revokeApiKeyAction, deleteWebhookAction } from "@/server/actions/platform";
import { fmtDateTime, serialize } from "@/lib/utils";
import { appUrl } from "@/lib/email";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "integration.manage")) return <Forbidden />;
  const [keys, hooks] = await Promise.all([listApiKeys(ctx), listWebhooks(ctx)]);
  const slug = ctx.org.slug;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>API keys</CardTitle>
          <CardDescription>
            Read-only access to the cost API and report exports. Send <code>Authorization: Bearer &lt;key&gt;</code> to <code>{appUrl(`/api/v1/cost/overview?org=${slug}`)}</code>. Limit: 1000 requests per hour per key. Only a hash of each key is stored.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <CreateApiKey orgSlug={slug} />
          <Table>
            <THead><TR><TH>Name</TH><TH>Key</TH><TH>Last used</TH><TH>Expires</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {keys.length === 0 && <TR><TD colSpan={6} className="py-6 text-center text-muted-foreground">No API keys.</TD></TR>}
              {keys.map((k) => {
                const expired = k.expiresAt && k.expiresAt < new Date();
                return (
                  <TR key={k.id}>
                    <TD className="font-medium">{k.name}</TD>
                    <TD className="font-mono text-xs">{k.prefix}…</TD>
                    <TD className="text-sm">{k.lastUsedAt ? fmtDateTime(k.lastUsedAt) : "Never"}</TD>
                    <TD className="text-sm">{k.expiresAt ? fmtDateTime(k.expiresAt) : "Never"}</TD>
                    <TD>{k.revokedAt ? <Badge tone="red">Revoked</Badge> : expired ? <Badge tone="amber">Expired</Badge> : <Badge tone="green">Active</Badge>}</TD>
                    <TD className="text-right">{!k.revokedAt && <ConfirmAction trigger={<Button variant="ghost" size="sm">Revoke</Button>} title="Revoke API key" description={`${k.name} stops working immediately.`} destructive action={revokeApiKeyAction} orgSlug={slug} input={k.id} success="Key revoked" />}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Webhooks</CardTitle>
          <CardDescription>Signed HTTPS notifications to your systems. Only public https endpoints are accepted. Deliveries are retried up to 6 times; each attempt is listed below.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <WebhookDialog orgSlug={slug} events={WEBHOOK_EVENTS} trigger={<Button size="sm">Add webhook</Button>} />
          {hooks.length === 0 && <p className="text-sm text-muted-foreground">No webhooks.</p>}
          {hooks.map((h) => (
            <div key={h.id} className="rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{h.name} {h.enabled ? <Badge tone="green">Enabled</Badge> : <Badge>Disabled</Badge>}</p>
                  <p className="break-all font-mono text-xs text-muted-foreground">{h.url}</p>
                  <p className="text-xs text-muted-foreground">{h.events.join(", ")}</p>
                </div>
                <div className="flex gap-1">
                  <TestWebhook orgSlug={slug} id={h.id} />
                  <WebhookDialog orgSlug={slug} events={WEBHOOK_EVENTS} hook={serialize(h)} trigger={<Button size="sm" variant="ghost"><Pencil /> Edit</Button>} />
                  <ConfirmAction trigger={<Button size="sm" variant="ghost"><Trash2 /> Delete</Button>} title="Delete webhook" description={h.name} destructive action={deleteWebhookAction} orgSlug={slug} input={h.id} success="Deleted" />
                </div>
              </div>
              {h.deliveries.length > 0 && (
                <Table className="mt-2">
                  <THead><TR><TH>When</TH><TH>Event</TH><TH>Status</TH><TH>Attempts</TH><TH>Response</TH></TR></THead>
                  <TBody>
                    {h.deliveries.map((d) => (
                      <TR key={d.id}>
                        <TD className="text-xs">{fmtDateTime(d.createdAt)}</TD>
                        <TD className="text-xs">{d.event}</TD>
                        <TD><Badge tone={d.status === "SUCCESS" ? "green" : d.status === "FAILED" ? "red" : "amber"}>{d.status.toLowerCase()}</Badge></TD>
                        <TD className="text-xs">{d.attempts}</TD>
                        <TD className="text-xs">{d.responseCode ? `HTTP ${d.responseCode}` : ""} {d.error || ""}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
