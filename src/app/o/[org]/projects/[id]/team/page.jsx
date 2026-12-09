import { pageCtx, loadProject } from "@/lib/page";
import { prisma } from "@/lib/db";
import { Avatar } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { isOverdue } from "@/lib/calc/tasks";
import { fmtMinutes, fmtDate } from "@/lib/utils";

export default async function ProjectTeamPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const [tasks, time, roles] = await Promise.all([
    prisma.task.findMany({ where: { projectId: p.id, archivedAt: null }, select: { dueDate: true, estimatedHours: true, status: { select: { category: true } }, assignees: { select: { userId: true } } } }),
    prisma.timeEntry.groupBy({ by: ["userId"], where: { projectId: p.id, endedAt: { not: null } }, _sum: { minutes: true } }),
    prisma.membership.findMany({ where: { orgId: ctx.orgId, userId: { in: p.members.map((m) => m.userId) } }, include: { role: { select: { name: true } }, department: { select: { name: true } } } }),
  ]);
  const now = new Date();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Team membership is managed in the project settings. Assigning a task to someone automatically adds them to the team.</p>
      <div className="overflow-hidden rounded-lg border bg-white">
        <Table>
          <THead><TR><TH>Member</TH><TH>Role</TH><TH>Department</TH><TH className="text-right">Open tasks</TH><TH className="text-right">Overdue</TH><TH className="text-right">Done</TH><TH className="text-right">Open est. hours</TH><TH className="text-right">Time logged</TH><TH>Joined</TH></TR></THead>
          <TBody>
            {p.members.map((m) => {
              const mine = tasks.filter((t) => t.assignees.some((a) => a.userId === m.userId));
              const open = mine.filter((t) => !["DONE", "CANCELLED"].includes(t.status.category));
              const r = roles.find((x) => x.userId === m.userId);
              return (
                <TR key={m.userId}>
                  <TD><span className="flex items-center gap-2"><Avatar name={m.user.name} color={m.user.avatarColor} size={26} /><span><span className="font-medium">{m.user.name}</span>{m.userId === p.managerId && <Badge tone="indigo" className="ml-1.5">Project manager</Badge>}<div className="text-xs text-muted-foreground">{m.user.email}</div></span></span></TD>
                  <TD className="text-sm">{r?.role.name}{m.role ? ` · ${m.role}` : ""}</TD>
                  <TD className="text-sm">{r?.department?.name || "—"}</TD>
                  <TD className="text-right tabular-nums">{open.length}</TD>
                  <TD className="text-right tabular-nums">{open.filter((t) => isOverdue({ dueDate: t.dueDate, category: t.status.category }, now)).length}</TD>
                  <TD className="text-right tabular-nums">{mine.filter((t) => t.status.category === "DONE").length}</TD>
                  <TD className="text-right tabular-nums">{open.reduce((s, t) => s + Number(t.estimatedHours || 0), 0)}</TD>
                  <TD className="text-right tabular-nums">{fmtMinutes(time.find((x) => x.userId === m.userId)?._sum.minutes || 0)}</TD>
                  <TD className="text-xs text-muted-foreground">{fmtDate(m.addedAt)}</TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
