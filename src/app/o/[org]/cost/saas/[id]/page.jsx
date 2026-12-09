import { notFound } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { costScope } from "@/server/cost/common";
import { costFormOpts, costPerms } from "@/lib/cost-page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { ConfirmAction } from "@/components/app/confirm";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { SubscriptionDialog, LicenseDialog } from "@/components/cost/forms";
import { removeLicenseAction, cancelSubscriptionAction } from "@/server/actions/cost";
import { money, fmtDate, serialize } from "@/lib/utils";

export default async function SubscriptionPage({ params }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  const s = await prisma.subscription.findFirst({ where: costScope(ctx, { id }), include: { department: true, supplier: true, licenses: { where: { removedAt: null }, orderBy: { assigneeEmail: "asc" } }, prices: { orderBy: { effectiveDate: "desc" } } } });
  if (!s) notFound();
  const [opts, leavers] = await Promise.all([costFormOpts(ctx), prisma.employee.findMany({ where: { orgId: ctx.orgId, status: "TERMINATED", email: { in: s.licenses.map((l) => l.assigneeEmail) } }, select: { email: true, terminatedAt: true } })]);
  const left = Object.fromEntries(leavers.map((l) => [l.email, l.terminatedAt]));
  const perms = costPerms(ctx);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/o/${ctx.org.slug}/cost/saas`} className="text-sm text-muted-foreground hover:underline">← SaaS & licenses</Link>
          <h2 className="mt-1 text-lg font-semibold">{s.name}</h2>
          <p className="text-sm text-muted-foreground">{s.vendor} · {money(s.cost, s.currency)} per {s.billingCycle === "ANNUAL" ? "year" : "month"} · {s.seatsPurchased} seats · {s.department?.name || "no department"}{s.supplier ? ` · supplier ${s.supplier.name}` : ""}</p>
        </div>
        {perms.manage && s.status === "ACTIVE" && (
          <div className="flex gap-2">
            <SubscriptionDialog orgSlug={ctx.org.slug} opts={opts} sub={serialize(s)} trigger={<Button size="sm" variant="outline">Edit</Button>} />
            <ConfirmAction trigger={<Button size="sm" variant="outline">Mark cancelled</Button>} title="Mark subscription cancelled" description="Record that the subscription was cancelled with the vendor." reason="optional" action={cancelSubscriptionAction} orgSlug={ctx.org.slug} input={{ id: s.id }} reasonField="reason" success="Marked cancelled" />
          </div>
        )}
      </div>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle>Licenses ({s.licenses.length} of {s.seatsPurchased})</CardTitle>{perms.manage && <LicenseDialog orgSlug={ctx.org.slug} subscriptionId={s.id} trigger={<Button size="sm"><Plus /> Assign</Button>} />}</CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>User</TH><TH>Last active</TH><TH>Usage source</TH><TH /></TR></THead>
            <TBody>
              {s.licenses.length === 0 && <TR><TD colSpan={4} className="py-6 text-center text-muted-foreground">No licenses assigned.</TD></TR>}
              {s.licenses.map((l) => (
                <TR key={l.id}>
                  <TD>{l.assigneeName || l.assigneeEmail}<div className="text-xs text-muted-foreground">{l.assigneeEmail}</div>{left[l.assigneeEmail] !== undefined && <Badge tone="red">left {left[l.assigneeEmail] ? fmtDate(left[l.assigneeEmail]) : ""}</Badge>}</TD>
                  <TD>{l.lastActiveAt ? fmtDate(l.lastActiveAt) : "—"}</TD>
                  <TD><Badge>{l.activitySource === "NONE" ? "unknown" : l.activitySource.toLowerCase()}</Badge></TD>
                  <TD className="text-right">{perms.manage && <ConfirmAction trigger={<Button size="sm" variant="ghost">Remove</Button>} title="Remove license" description={l.assigneeEmail} action={removeLicenseAction} orgSlug={ctx.org.slug} input={l.id} success="Removed" />}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Price history</CardTitle></CardHeader>
        <CardContent>
          <ul className="space-y-1 text-sm">{s.prices.map((p) => <li key={p.id} className="flex justify-between"><span>{fmtDate(p.effectiveDate)} {p.note ? <span className="text-muted-foreground">— {p.note}</span> : null}</span><span className="tabular-nums">{money(p.cost, p.currency)}</span></li>)}</ul>
        </CardContent>
      </Card>
    </div>
  );
}
