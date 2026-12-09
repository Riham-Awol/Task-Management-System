import Link from "next/link";
import { Plus, Pencil, Trash2, ArrowLeft } from "lucide-react";
import { pageCtx, memberOptions } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { ConfirmAction } from "@/components/app/confirm";
import { ScheduleDialog, RunScheduleNow } from "@/components/platform/forms";
import { availableReports, REPORTS } from "@/server/reports";
import { listSchedules } from "@/server/platform/scheduled-reports";
import { deleteScheduleAction } from "@/server/actions/platform";
import { fmtDateTime, serialize } from "@/lib/utils";

export const metadata = { title: "Scheduled reports" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function ScheduledReportsPage({ params }) {
  const ctx = await pageCtx(params);
  const reports = availableReports(ctx);
  if (!reports.length) return <Forbidden />;
  const [schedules, members, received] = await Promise.all([
    listSchedules(ctx),
    memberOptions(ctx),
    prisma.reportRun.findMany({ where: { orgId: ctx.orgId, recipientId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 20, include: { schedule: { select: { name: true } } } }),
  ]);
  const opts = { reports: reports.map((r) => ({ value: r.key, label: r.title })), members, me: ctx.userId, canSendToOthers: hasPerm(ctx, "automation.manage") };
  const names = Object.fromEntries(members.map((m) => [m.value, m.label]));
  const slug = ctx.org.slug;
  const when = (s) => `${s.frequency === "DAILY" ? "Daily" : s.frequency === "WEEKLY" ? `Every ${DAYS[s.dayOfWeek]}` : `Monthly on day ${s.dayOfMonth}`} at ${String(s.hourUtc).padStart(2, "0")}:00 UTC`;
  return (
    <div className="space-y-6">
      <Link href={`/o/${slug}/reports`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Reports</Link>
      <PageHeader title="Scheduled reports" description="Reports delivered automatically as in-app notifications (and by email when email is configured). Each recipient receives only the data they are allowed to see." actions={<ScheduleDialog orgSlug={slug} opts={opts} trigger={<Button size="sm"><Plus /> Schedule a report</Button>} />} />
      <div className="overflow-x-auto rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Name</TH><TH>Report</TH><TH>When</TH><TH>Recipients</TH><TH>Next run</TH><TH>Last run</TH><TH /></TR></THead>
          <TBody>
            {schedules.length === 0 && <TR><TD colSpan={7} className="py-8 text-center text-muted-foreground">No scheduled reports.</TD></TR>}
            {schedules.map((s) => (
              <TR key={s.id}>
                <TD className="font-medium">{s.name} {!s.enabled && <Badge>Paused</Badge>}</TD>
                <TD className="text-sm">{REPORTS[s.reportKey]?.title || s.reportKey} · {s.format.toUpperCase()}</TD>
                <TD className="text-sm">{when(s)}</TD>
                <TD className="text-sm">{s.recipientIds.map((id) => names[id] || "Former member").join(", ")}</TD>
                <TD className="whitespace-nowrap text-sm">{s.enabled ? fmtDateTime(s.nextRunAt) : "—"}</TD>
                <TD className="text-xs text-muted-foreground">{s.lastRunAt ? `${fmtDateTime(s.lastRunAt)} · ${s.runs.filter((r) => r.createdAt >= s.lastRunAt).map((r) => r.status.toLowerCase()).join(", ") || "no recipients"}` : "Never"}</TD>
                <TD className="whitespace-nowrap text-right">
                  <RunScheduleNow orgSlug={slug} id={s.id} />
                  <ScheduleDialog orgSlug={slug} opts={opts} schedule={serialize(s)} trigger={<Button size="sm" variant="ghost"><Pencil /></Button>} />
                  <ConfirmAction trigger={<Button size="sm" variant="ghost"><Trash2 /></Button>} title="Delete schedule" description={s.name} destructive action={deleteScheduleAction} orgSlug={slug} input={s.id} success="Deleted" />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </div>
      <div>
        <h2 className="mb-2 font-semibold">Delivered to me</h2>
        <div className="overflow-x-auto rounded-lg border bg-white">
          <Table>
            <THead><TR><TH>When</TH><TH>Schedule</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {received.length === 0 && <TR><TD colSpan={4} className="py-6 text-center text-muted-foreground">Nothing delivered yet.</TD></TR>}
              {received.map((r) => (
                <TR key={r.id}>
                  <TD className="text-sm">{fmtDateTime(r.createdAt)}</TD>
                  <TD className="text-sm">{r.schedule.name}</TD>
                  <TD><Badge tone={r.status === "DELIVERED" ? "green" : r.status === "FAILED" ? "red" : "amber"}>{r.status.toLowerCase()}</Badge> <span className="text-xs text-muted-foreground">{r.error}</span></TD>
                  <TD className="text-right">{r.status === "DELIVERED" && <a className="text-sm text-primary underline" href={`/api/report-runs/${r.id}`}>Download {r.fileName}</a>}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
