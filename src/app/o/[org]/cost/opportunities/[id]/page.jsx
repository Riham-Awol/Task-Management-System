import { notFound } from "next/navigation";
import Link from "next/link";
import { pageCtx } from "@/lib/page";
import { getOpportunity } from "@/server/cost/savings";
import { costFormOpts, costPerms, targetOptions } from "@/lib/cost-page";
import { OPP_STATUS, VER_STATUS, CATEGORY_LABELS } from "@/lib/cost/labels";
import { TRANSITIONS, TRANSITION_RULES, OPPORTUNITY_STATUSES } from "@/lib/cost/savings";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmAction } from "@/components/app/confirm";
import { OpportunityDialog, VerificationForm, Decision } from "@/components/cost/forms";
import { CommentBox } from "@/components/cost/comment-box";
import { transitionOpportunityAction, decideVerificationAction } from "@/server/actions/cost";
import { money, fmtDate, fmtDateTime, serialize } from "@/lib/utils";
import { D } from "@/lib/calc/money";
import { NotFoundError } from "@/lib/errors";

const LABEL = { UNDER_REVIEW: "Send for review", APPROVED: "Approve", REJECTED: "Reject", IN_PROGRESS: "Start implementation", IMPLEMENTED: "Mark implemented", CLOSED: "Close" };

export default async function OpportunityPage({ params }) {
  const ctx = await pageCtx(params);
  const { id } = await params;
  let o;
  try { o = await getOpportunity(ctx, id); } catch (e) { if (e instanceof NotFoundError) notFound(); throw e; }
  const [opts, targets] = await Promise.all([costFormOpts(ctx), targetOptions(ctx)]);
  const perms = costPerms(ctx);
  const c = ctx.org.baseCurrency;
  const names = Object.fromEntries(opts.members.map((m) => [m.value, m.label]));
  const isOwner = o.ownerId === ctx.userId;
  const moves = (TRANSITIONS[o.status] || []).filter((to) => { const r = TRANSITION_RULES[to]; return ctx.perms.has(r.perm) || (r.ownerMay && isOwner); });
  const net = D(o.estimatedMonthlySavings).times(12).plus(D(o.estimatedOneTimeSavings)).minus(D(o.estimatedImplementationCost));
  const targetLabel = o.targetType === "Category" ? CATEGORY_LABELS[o.targetId] : [...(targets[o.targetType] || [])].find((t) => t.value === o.targetId)?.label;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/o/${ctx.org.slug}/cost/opportunities`} className="text-sm text-muted-foreground hover:underline">← Savings opportunities</Link>
          <h2 className="mt-1 text-lg font-semibold">#{o.number} {o.title}</h2>
          <div className="mt-1 flex flex-wrap gap-2"><Badge tone={OPP_STATUS[o.status][1]}>{OPP_STATUS[o.status][0]}</Badge><Badge>{CATEGORY_LABELS[o.category]}</Badge>{o.department && <Badge tone="indigo">{o.department.name}</Badge>}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {perms.savings && !["VERIFIED", "CLOSED"].includes(o.status) && <OpportunityDialog orgSlug={ctx.org.slug} opts={opts} targets={targets} opp={serialize(o)} trigger={<Button variant="outline" size="sm">Edit</Button>} />}
          {moves.map((to) => (
            <ConfirmAction key={to} trigger={<Button size="sm" variant={to === "REJECTED" || to === "CLOSED" ? "outline" : "default"}>{LABEL[to]}</Button>} title={`${LABEL[to]}?`} description={`#${o.number} ${o.title}`}
              reason={TRANSITION_RULES[to].reason || (to !== "CLOSED" && OPPORTUNITY_STATUSES.indexOf(to) < OPPORTUNITY_STATUSES.indexOf(o.status)) ? "required" : "optional"}
              destructive={to === "REJECTED"} action={transitionOpportunityAction} orgSlug={ctx.org.slug} input={{ id: o.id, to }} reasonField="reason" success="Status updated" />
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="whitespace-pre-wrap">{o.description}</p>
            <p><strong>Recommended action:</strong> {o.recommendedAction}</p>
            {o.evidence && <div><strong>Evidence</strong><pre className="mt-1 whitespace-pre-wrap rounded-md bg-slate-50 p-3 font-sans text-xs">{o.evidence}</pre></div>}
            <dl className="grid grid-cols-2 gap-3 border-t pt-3 sm:grid-cols-3">
              <div><dt className="text-muted-foreground">Owner</dt><dd>{names[o.ownerId] || "Unassigned"}</dd></div>
              <div><dt className="text-muted-foreground">Confidence</dt><dd>{o.confidence}%</dd></div>
              <div><dt className="text-muted-foreground">Risk / difficulty</dt><dd>{o.risk.toLowerCase()} / {o.difficulty.toLowerCase()}</dd></div>
              <div><dt className="text-muted-foreground">Measured cost</dt><dd>{o.targetType ? `${o.targetType}: ${targetLabel || "—"}` : "Not linked to ledger"}</dd></div>
              <div><dt className="text-muted-foreground">Review date</dt><dd>{o.reviewDate ? fmtDate(o.reviewDate) : "—"}</dd></div>
              {o.finding && <div><dt className="text-muted-foreground">Source</dt><dd><Link className="text-primary" href={`/o/${ctx.org.slug}/cost/leakage?status=CONVERTED`}>Leakage finding</Link></dd></div>}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Estimate</CardTitle><CardDescription>Not realized savings.</CardDescription></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {[["Current monthly cost", o.currentMonthlyCost], ["Monthly savings", o.estimatedMonthlySavings], ["Annualized", D(o.estimatedMonthlySavings).times(12)], ["One-time savings", o.estimatedOneTimeSavings], ["Implementation cost", D(o.estimatedImplementationCost).negated()]].map(([l, v]) => (
              <div key={l} className="flex justify-between"><span className="text-muted-foreground">{l}</span><span className="tabular-nums">{money(Number(v), c)}</span></div>
            ))}
            <div className="flex justify-between border-t pt-2 font-medium"><span>Estimated first-year net</span><span className="tabular-nums">{money(net.toNumber(), c)}</span></div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Savings verification</CardTitle><CardDescription>Realized savings are measured after implementation and approved by someone other than the owner and the submitter.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {o.verifications.map((v) => (
            <div key={v.id} className="rounded-md border p-3 text-sm" data-verification={v.status}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2"><Badge tone={VER_STATUS[v.status][1]}>{VER_STATUS[v.status][0]}</Badge><span className="text-muted-foreground">{v.method === "SPEND_COMPARISON" ? "Measured from ledger" : "Manual evidence"} · submitted by {names[v.submittedById] || "—"} {fmtDate(v.createdAt)}</span></div>
                <div className="font-semibold tabular-nums">Net {money(Number(v.netSavings), v.currency)}</div>
              </div>
              <p className="mt-2 text-muted-foreground">{v.calculation?.explanation}</p>
              <p className="mt-1 text-xs text-muted-foreground">Baseline {fmtDate(v.baselineStart)}–{fmtDate(v.baselineEnd)} · after {fmtDate(v.verifyStart)}–{fmtDate(v.verifyEnd)}{v.evidence ? ` · Evidence: ${v.evidence}` : ""}</p>
              {v.verifiedById && <p className="mt-1 text-xs">{v.status === "VERIFIED" ? "Verified" : "Decided"} by {names[v.verifiedById] || "—"} on {fmtDate(v.verifiedAt)}{v.decisionNote ? ` — ${v.decisionNote}` : ""}</p>}
              {v.status === "PENDING" && perms.verify && v.submittedById !== ctx.userId && !isOwner && (
                <div className="mt-2 flex gap-2">
                  <Decision orgSlug={ctx.org.slug} action={decideVerificationAction} id={v.id} decision="VERIFIED" label="Verify savings" description={`Confirm net savings of ${money(Number(v.netSavings), v.currency)}.`} trigger={<Button size="sm">Verify</Button>} success="Savings verified" />
                  <Decision orgSlug={ctx.org.slug} action={decideVerificationAction} id={v.id} decision="REJECTED" label="Reject verification" required trigger={<Button size="sm" variant="outline">Reject</Button>} success="Rejected" />
                </div>
              )}
            </div>
          ))}
          {o.status === "IMPLEMENTED" && perms.savings && !o.verifications.some((v) => v.status === "PENDING") && <VerificationForm orgSlug={ctx.org.slug} opp={serialize(o)} currency={c} />}
          {o.status !== "IMPLEMENTED" && o.verifications.length === 0 && <p className="text-sm text-muted-foreground">Verification becomes available once the opportunity is implemented.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>History</CardTitle><CardDescription>Append-only — entries cannot be edited or deleted.</CardDescription></CardHeader>
        <CardContent>
          <ol className="space-y-2 text-sm">
            {o.events.map((e) => (
              <li key={e.id} className="flex gap-3"><span className="w-36 shrink-0 text-xs text-muted-foreground">{fmtDateTime(e.createdAt)}</span><span><strong>{names[e.actorId] || "Someone"}</strong> {e.type === "STATUS" || e.type === "CREATED" ? <>{e.fromStatus ? `${OPP_STATUS[e.fromStatus][0]} → ` : "created as "}{OPP_STATUS[e.toStatus]?.[0]}</> : e.type.toLowerCase()}{e.comment ? `: ${e.comment}` : ""}</span></li>
            ))}
          </ol>
          {(perms.savings || isOwner) && <CommentBox orgSlug={ctx.org.slug} id={o.id} />}
        </CardContent>
      </Card>
    </div>
  );
}
