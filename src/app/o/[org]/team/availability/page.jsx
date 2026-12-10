import Link from "next/link";
import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { listTimeOff, openTasksDueBetween } from "@/server/time-off";
import { PageHeader, Avatar } from "@/components/ui/misc";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TabNav } from "@/components/app/filters";
import { TimeOffButtons, TimeOffRowActions, HandoverButton } from "@/components/app/time-off";
import { handoverTasks, handoverCandidates } from "@/server/handover";
import { TIME_OFF_KINDS } from "@/lib/constants";
import { awayOn, eachDay, isWeekday, weekStart, addDays, toDay } from "@/lib/calc/availability";
import { fmtDate, serialize } from "@/lib/utils";
import { teamTabs } from "@/lib/team-tabs";

export const metadata = { title: "Team availability" };

const WEEKS = 4;
const KIND_CELL = { VACATION: "bg-sky-400", SICK: "bg-rose-400", PERSONAL: "bg-violet-400", TRAINING: "bg-amber-400", HOLIDAY: "bg-emerald-400", OTHER: "bg-slate-400", AWAY: "bg-slate-400" };
const KIND_LABEL = { ...TIME_OFF_KINDS, AWAY: "Away" };
const range = (a, b) => (toDay(a).getTime() === toDay(b).getTime() ? fmtDate(a) : `${fmtDate(a, { year: undefined })} – ${fmtDate(b)}`);

export default async function AvailabilityPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const requested = /^\d{4}-\d{2}-\d{2}$/.test(sp?.start || "") ? new Date(`${sp.start}T00:00:00Z`) : new Date();
  const from = weekStart(Number.isNaN(requested.getTime()) ? new Date() : requested);
  const to = addDays(from, WEEKS * 7 - 1);
  const today = toDay(new Date());
  const canManage = hasPerm(ctx, "member.manage");

  const [members, entries, upcoming] = await Promise.all([
    prisma.membership.findMany({ where: { orgId: ctx.orgId, status: "ACTIVE", role: { isClient: false } }, select: { userId: true, user: { select: { name: true, avatarColor: true } } }, orderBy: { user: { name: "asc" } } }),
    listTimeOff(ctx, { from, to }),
    listTimeOff(ctx, { from: today, to: addDays(today, 90) }),
  ]);
  const days = eachDay(from, to);
  const holidays = entries.filter((e) => e.userId === null);
  const mine = upcoming.filter((e) => e.userId === ctx.userId);
  const coverage = await Promise.all(mine.map((e) => openTasksDueBetween(ctx, ctx.userId, e.startDate, e.endDate)));
  const editable = (e) => e.userId === ctx.userId || canManage;
  // Handover options for absences this viewer may hand over: their own, or anyone's for people managers.
  const handover = Object.fromEntries(await Promise.all(upcoming.filter((e) => e.userId && editable(e)).map(async (e) => {
    const tasks = await handoverTasks(ctx, e);
    const candidates = tasks.length ? await handoverCandidates(ctx, e, tasks) : [];
    return [e.id, serialize({ tasks, candidates })];
  })));
  const memberOptions = members.map((m) => ({ value: m.userId, label: m.user.name }));
  const prev = addDays(from, -7 * WEEKS).toISOString().slice(0, 10);
  const next = addDays(from, 7 * WEEKS).toISOString().slice(0, 10);
  const base = `/o/${ctx.org.slug}/team/availability`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team availability"
        description="Who is away and when, so work can be planned around it. Everyone sees who is away; the reason is private to the person and people managers."
        actions={<TimeOffButtons orgSlug={ctx.org.slug} members={memberOptions} currentUserId={ctx.userId} canManage={canManage} />}
      />
      <TabNav tabs={teamTabs(ctx.org.slug)} />

      {mine.some((_, i) => coverage[i].length) && (
        <Card className="border-amber-200 bg-amber-50/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-900"><TriangleAlert className="size-4" /> Work due while you're away</CardTitle>
            <CardDescription>These open tasks are assigned to you and fall due during your time off. Hand them over or move the dates before you leave.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {mine.map((e, i) => coverage[i].length > 0 && (
              <div key={e.id}>
                <div className="flex flex-wrap items-center justify-between gap-2"><div className="text-xs font-semibold uppercase tracking-wide text-amber-800">{range(e.startDate, e.endDate)}</div>{handover[e.id] && <HandoverButton absenceId={e.id} personName={e.user?.name} self {...handover[e.id]} orgSlug={ctx.org.slug} />}</div>
                <ul className="mt-1 space-y-1">{coverage[i].map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 text-sm"><Link href={`/o/${ctx.org.slug}/tasks/${t.id}`} className="truncate font-medium text-slate-800 hover:underline">{t.project?.code ? `${t.project.code} · ` : ""}{t.title}</Link><span className="shrink-0 text-xs text-slate-600">Due {fmtDate(t.dueDate)}</span></li>
                ))}</ul>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>{fmtDate(from, { year: undefined })} – {fmtDate(to)}</CardTitle>
          <div className="flex items-center gap-1">
            <Link href={`${base}?start=${prev}`} className="grid size-8 place-items-center rounded-md border hover:bg-muted" aria-label="Previous four weeks"><ChevronLeft className="size-4" /></Link>
            <Link href={base} className="rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted">This week</Link>
            <Link href={`${base}?start=${next}`} className="grid size-8 place-items-center rounded-md border hover:bg-muted" aria-label="Next four weeks"><ChevronRight className="size-4" /></Link>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-xs" aria-label="Availability grid">
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-10 min-w-40 bg-white pb-2 text-left font-medium text-muted-foreground">Member</th>
                  {days.map((d) => {
                    const hol = holidays.find((h) => awayOn([h], null, d));
                    const isToday = d.getTime() === today.getTime();
                    return (
                      <th key={d.toISOString()} scope="col" title={hol ? `${hol.note || "Holiday"}` : undefined} className={`min-w-7 pb-2 text-center font-normal ${isWeekday(d) ? "text-slate-600" : "text-slate-300"} ${isToday ? "font-bold text-primary" : ""}`}>
                        <div>{d.toLocaleDateString("en-US", { weekday: "narrow", timeZone: "UTC" })}</div>
                        <div className={isToday ? "mx-auto grid size-5 place-items-center rounded-full bg-primary text-white" : ""}>{d.getUTCDate()}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const away = days.filter((d) => isWeekday(d) && awayOn(entries, m.userId, d)).length;
                  return (
                    <tr key={m.userId}>
                      <th scope="row" className="sticky left-0 z-10 border-t bg-white py-1.5 pr-3 text-left font-normal">
                        <span className="flex items-center gap-2"><Avatar name={m.user.name} color={m.user.avatarColor} size={22} /><span className="truncate text-sm text-slate-800">{m.user.name}</span>{away > 0 && <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{away}d</span>}</span>
                      </th>
                      {days.map((d) => {
                        const e = awayOn(entries, m.userId, d);
                        const weekend = !isWeekday(d);
                        const label = e ? `${m.user.name}: ${KIND_LABEL[e.kind]}${e.userId === null && e.note ? ` (${e.note})` : ""} · ${fmtDate(d)}` : undefined;
                        return (
                          <td key={d.toISOString()} className={`border-t p-0.5 ${weekend ? "bg-slate-50" : ""}`}>
                            {e && !weekend ? <div className={`h-6 rounded ${KIND_CELL[e.kind]}`} title={label} aria-label={label} role="img" /> : <div className="h-6" />}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label="Legend">
            {Object.entries(KIND_LABEL).filter(([k]) => canManage ? k !== "AWAY" : ["HOLIDAY", "AWAY"].includes(k)).map(([k, l]) => <li key={k} className="flex items-center gap-1.5"><span className={`size-3 rounded ${KIND_CELL[k]}`} />{k === "AWAY" ? "Away (colleague)" : l}</li>)}
            {!canManage && <li className="flex items-center gap-1.5">Your own entries show their type: {Object.entries(TIME_OFF_KINDS).filter(([k]) => k !== "HOLIDAY").map(([k, l]) => <span key={k} className="inline-flex items-center gap-1"><span className={`size-3 rounded ${KIND_CELL[k]}`} />{l}</span>)}</li>}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Upcoming time off</CardTitle><CardDescription>The next 90 days.</CardDescription></CardHeader>
        <CardContent>
          {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">Nobody has time off booked in the next 90 days.</p> : (
            <ul className="divide-y">
              {upcoming.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  {e.userId ? <Avatar name={e.user.name} color={e.user.avatarColor} size={26} /> : <span className={`size-[26px] rounded-full ${KIND_CELL.HOLIDAY}`} aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-800">{e.userId ? e.user.name : e.note || "Organization holiday"}</div>
                    <div className="text-xs text-muted-foreground">{range(e.startDate, e.endDate)}{e.note && e.userId ? ` · ${e.note}` : ""}</div>
                  </div>
                  <Badge tone={e.kind === "HOLIDAY" ? "green" : e.private ? "slate" : "blue"}>{KIND_LABEL[e.kind]}</Badge>
                  {e.userId && e.userId !== ctx.userId && handover[e.id] && <HandoverButton absenceId={e.id} personName={e.user.name} {...handover[e.id]} orgSlug={ctx.org.slug} />}
                  {editable(e) && (e.userId !== null || canManage) && <TimeOffRowActions entry={serialize(e)} orgSlug={ctx.org.slug} members={memberOptions} canManage={canManage} />}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
