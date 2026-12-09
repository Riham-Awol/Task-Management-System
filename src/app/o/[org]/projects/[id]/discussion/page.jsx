import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { CommentThread } from "@/components/app/comments";
import { serialize, fmtDateTime } from "@/lib/utils";

export default async function ProjectDiscussionPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const [comments, announcements] = await Promise.all([
    prisma.comment.findMany({ where: { orgId: ctx.orgId, projectId: p.id, taskId: null, bugId: null }, include: { author: { select: { id: true, name: true, avatarColor: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.announcement.findMany({ where: { orgId: ctx.orgId, projectId: p.id }, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], take: 10 }),
  ]);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>Project discussion</CardTitle></CardHeader>
        <CardContent><CommentThread comments={serialize(comments)} target={{ projectId: p.id }} orgSlug={ctx.org.slug} currentUserId={ctx.userId} canModerate={hasPerm(ctx, "communication.manage")} allowClientVisible={p.clientPortalEnabled} placeholder="Discuss the project with the team… @mention people. Tick “Visible to client” to reply to the client portal." /></CardContent>
      </Card>
      <Card className="h-fit">
        <CardHeader><CardTitle>Project announcements</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {announcements.length === 0 && <p className="text-sm text-muted-foreground">No announcements. Post them from Communication.</p>}
          {announcements.map((a) => <div key={a.id} className="text-sm"><div className="font-medium">{a.pinned && "📌 "}{a.title}</div><p className="whitespace-pre-wrap text-slate-600">{a.body}</p><div className="text-xs text-muted-foreground">{fmtDateTime(a.createdAt)}</div></div>)}
        </CardContent>
      </Card>
    </div>
  );
}
