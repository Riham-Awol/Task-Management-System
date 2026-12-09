import Link from "next/link";
import { pageCtx, projectOptions, memberOptions } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm, projectScope } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { TabNav } from "@/components/app/filters";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { AnnouncementComposer, DeleteAnnouncement, MeetingDialog, DecisionDialog } from "./client";
import { fmtDate, fmtDateTime, relTime } from "@/lib/utils";

export const metadata = { title: "Communication" };

export default async function CommunicationPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  const sp = await searchParams;
  const tab = ["meetings", "decisions"].includes(sp.tab) ? sp.tab : "announcements";
  const visible = { OR: [{ projectId: null }, { project: projectScope(ctx) }] };
  const manage = hasPerm(ctx, "communication.manage");
  const [projects, members] = await Promise.all([projectOptions(ctx), memberOptions(ctx)]);
  const base = `/o/${ctx.org.slug}/communication`;
  let body;
  if (tab === "announcements") {
    const list = await prisma.announcement.findMany({ where: { orgId: ctx.orgId, ...visible }, include: { project: { select: { name: true } } }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 100 });
    const authors = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: list.map((a) => a.authorId) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    body = (
      <div className="space-y-4">
        {manage && <AnnouncementComposer orgSlug={ctx.org.slug} projects={projects} />}
        {list.length === 0 && <p className="text-sm text-muted-foreground">No announcements yet.</p>}
        {list.map((a) => (
          <Card key={a.id} className={a.pinned ? "border-indigo-200" : ""}>
            <CardContent className="pt-4">
              <div className="flex items-start justify-between gap-2">
                <div><div className="flex flex-wrap items-center gap-2 font-semibold">{a.title}{a.pinned && <Badge tone="indigo">Pinned</Badge>}{a.project && <Badge tone="slate">{a.project.name}</Badge>}</div><div className="text-xs text-muted-foreground">{authors[a.authorId]} · {relTime(a.createdAt)}</div></div>
                {manage && <DeleteAnnouncement orgSlug={ctx.org.slug} id={a.id} />}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{a.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  } else if (tab === "meetings") {
    const list = await prisma.meeting.findMany({ where: { orgId: ctx.orgId, ...visible }, include: { project: { select: { name: true } }, _count: { select: { actionItems: true, decisions: true } } }, orderBy: { date: "desc" }, take: 200 });
    body = (
      <div className="space-y-3">
        {manage && <div className="flex justify-end"><MeetingDialog orgSlug={ctx.org.slug} projects={projects} members={members} /></div>}
        <div className="overflow-hidden rounded-lg border bg-white">
          {list.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No meetings recorded.</p> : (
            <Table><THead><TR><TH>Meeting</TH><TH>Project</TH><TH>Date</TH><TH className="text-right">Attendees</TH><TH className="text-right">Action items</TH><TH className="text-right">Decisions</TH></TR></THead>
              <TBody>{list.map((m) => <TR key={m.id}><TD><Link href={`${base}/meetings/${m.id}`} className="font-medium hover:text-primary">{m.title}</Link></TD><TD className="text-sm">{m.project?.name || "Company"}</TD><TD className="whitespace-nowrap text-sm">{fmtDateTime(m.date)}</TD><TD className="text-right">{m.attendeeIds.length}</TD><TD className="text-right">{m._count.actionItems}</TD><TD className="text-right">{m._count.decisions}</TD></TR>)}</TBody></Table>
          )}
        </div>
      </div>
    );
  } else {
    const list = await prisma.decision.findMany({ where: { orgId: ctx.orgId, ...visible }, include: { project: { select: { name: true } }, meeting: { select: { id: true, title: true } } }, orderBy: { decidedAt: "desc" }, take: 300 });
    const names = Object.fromEntries((await prisma.user.findMany({ where: { id: { in: list.map((d) => d.decidedById) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    body = (
      <div className="space-y-3">
        {manage && <div className="flex justify-end"><DecisionDialog orgSlug={ctx.org.slug} projects={projects} /></div>}
        <div className="overflow-hidden rounded-lg border bg-white">
          {list.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">The decision log is empty.</p> : (
            <Table><THead><TR><TH>Decision</TH><TH>Project</TH><TH>Rationale</TH><TH>Decided</TH><TH>Source</TH></TR></THead>
              <TBody>{list.map((d) => <TR key={d.id}><TD><div className="font-medium">{d.title}</div>{d.description && <div className="max-w-md text-xs text-muted-foreground">{d.description}</div>}</TD><TD className="text-sm">{d.project?.name || "Company"}</TD><TD className="max-w-xs text-sm text-slate-600">{d.rationale || "—"}</TD><TD className="whitespace-nowrap text-xs">{names[d.decidedById]}<div className="text-muted-foreground">{fmtDate(d.decidedAt)}</div></TD><TD className="text-sm">{d.meeting ? <Link className="hover:text-primary" href={`${base}/meetings/${d.meeting.id}`}>{d.meeting.title}</Link> : "—"}</TD></TR>)}</TBody></Table>
          )}
        </div>
      </div>
    );
  }
  return (
    <div>
      <PageHeader title="Communication" description="Announcements, meeting notes with action items, and the decision log. Task and project discussions live on their pages." />
      <TabNav tabs={[{ href: base, label: "Announcements", match: (p, s) => p === base && !s.get("tab") }, { href: `${base}?tab=meetings`, label: "Meetings" }, { href: `${base}?tab=decisions`, label: "Decision log" }]} />
      {body}
    </div>
  );
}
