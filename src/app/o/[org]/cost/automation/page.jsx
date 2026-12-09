import { Plus, Pencil, Trash2 } from "lucide-react";
import { pageCtx, memberOptions } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { prisma } from "@/lib/db";
import { Forbidden } from "@/components/app/forbidden";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/app/confirm";
import { RuleDialog, PreviewRule } from "@/components/platform/forms";
import { listRules } from "@/server/platform/automation";
import { deleteRuleAction } from "@/server/actions/platform";
import { FINDING_TYPES } from "@/lib/cost/detection";
import { describeRule } from "@/lib/cost/automation";
import { fmtDateTime, serialize } from "@/lib/utils";

export default async function AutomationPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "automation.manage")) return <Forbidden />;
  const [rules, members, roles, departments] = await Promise.all([
    listRules(ctx),
    memberOptions(ctx),
    prisma.role.findMany({ where: { orgId: ctx.orgId, isClient: false }, select: { key: true, name: true }, orderBy: { name: "asc" } }),
    prisma.department.findMany({ where: { orgId: ctx.orgId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const opts = {
    currency: ctx.org.baseCurrency,
    findingTypes: Object.entries(FINDING_TYPES).map(([value, label]) => ({ value, label })),
    roles: roles.map((r) => ({ value: r.key, label: r.name })),
    members,
    departments: departments.map((d) => ({ value: d.id, label: d.name })),
  };
  const deptName = Object.fromEntries(departments.map((d) => [d.id, d.name]));
  const slug = ctx.org.slug;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">Rules run after leakage detection, once per new finding. They can notify people, open a draft savings opportunity and send a webhook. They never approve, pay, cancel or change financial records. Each run is logged below.</p>
        <RuleDialog orgSlug={slug} opts={opts} trigger={<Button size="sm"><Plus /> New rule</Button>} />
      </div>
      {rules.length === 0 && <div className="rounded-lg border bg-white p-8 text-center text-sm text-muted-foreground">No automation rules yet.</div>}
      {rules.map((r) => (
        <div key={r.id} className="rounded-lg border bg-white p-4" data-testid="automation-rule">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-medium">{r.name} {r.enabled ? <Badge tone="green">Enabled</Badge> : <Badge>Disabled</Badge>}</p>
              <p className="text-sm text-muted-foreground">{describeRule(r.conditions, r.actions, { typeLabels: FINDING_TYPES, departmentName: deptName[r.conditions?.departmentId] })}</p>
              <p className="text-xs text-muted-foreground">Fired {r.fireCount} time(s){r.lastFiredAt ? `, last ${fmtDateTime(r.lastFiredAt)}` : ""}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <PreviewRule orgSlug={slug} conditions={r.conditions} />
              <RuleDialog orgSlug={slug} opts={opts} rule={serialize(r)} trigger={<Button size="sm" variant="ghost"><Pencil /> Edit</Button>} />
              <ConfirmAction trigger={<Button size="sm" variant="ghost"><Trash2 /> Delete</Button>} title="Delete rule" description={r.name} destructive action={deleteRuleAction} orgSlug={slug} input={r.id} success="Deleted" />
            </div>
          </div>
          {r.runs.length > 0 && (
            <ul className="mt-2 space-y-1 border-t pt-2 text-xs text-muted-foreground">
              {r.runs.map((x) => <li key={x.id}>{fmtDateTime(x.createdAt)} · {x.outcome?.status} · notified {x.outcome?.notified ?? 0}{x.outcome?.opportunityId ? " · draft opportunity opened" : ""}{x.outcome?.webhook ? " · webhook queued" : ""}{x.outcome?.errors?.length ? ` · ${x.outcome.errors.join("; ")}` : ""}</li>)}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
