import { Users, MailPlus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { listMembers } from "@/server/org";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Avatar, CardIcon } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Forbidden } from "@/components/app/forbidden";
import { InviteDialog, MemberRowActions, RevokeInvite } from "../forms";
import { fmtDate, serialize } from "@/lib/utils";

export default async function MembersPage({ params, searchParams }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "member.manage")) return <Forbidden />;
  const sp = await searchParams;
  const [members, roles, departments, clients, invites] = await Promise.all([
    listMembers(ctx),
    prisma.role.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } }),
    prisma.department.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } }),
    prisma.client.findMany({ where: { orgId: ctx.orgId, archivedAt: null }, orderBy: { name: "asc" } }),
    prisma.invitation.findMany({ where: { orgId: ctx.orgId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, include: { role: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const roleOpts = serialize(roles.filter((r) => r.key !== "OWNER" || ctx.role.key === "OWNER"));
  const deptOpts = departments.map((d) => ({ value: d.id, label: d.name }));
  const clientOpts = clients.map((c) => ({ value: c.id, label: c.name }));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-3"><CardTitle className="flex items-center gap-3"><CardIcon icon={Users} />Members ({members.length})</CardTitle><div className="max-w-md"><InviteDialog orgSlug={ctx.org.slug} roles={roleOpts} clients={clientOpts} defaultClientId={sp.inviteClient} /></div></CardHeader>
        <CardContent className="p-0">
          <Table>
            <THead><TR><TH>Member</TH><TH>Role</TH><TH>Department</TH><TH>Capacity</TH><TH>Status</TH><TH>Joined</TH><TH /></TR></THead>
            <TBody>{members.map((m) => (
              <TR key={m.id}>
                <TD><span className="flex items-center gap-2"><Avatar name={m.user.name} color={m.user.avatarColor} size={26} /><span><span className="font-medium">{m.user.name}</span><div className="text-xs text-muted-foreground">{m.user.email}{m.jobTitle ? ` · ${m.jobTitle}` : ""}</div></span></span></TD>
                <TD className="text-sm">{m.role.name}{m.client && <div className="text-xs text-muted-foreground">Client: {m.client.name}</div>}</TD>
                <TD className="text-sm">{m.department?.name || "—"}</TD>
                <TD className="text-sm">{m.role.isClient ? "—" : `${m.weeklyCapacityHours}h/wk`}</TD>
                <TD><Badge tone={m.status === "ACTIVE" ? "green" : "amber"}>{m.status.toLowerCase()}</Badge></TD>
                <TD className="text-xs text-muted-foreground">{fmtDate(m.joinedAt)}</TD>
                <TD className="text-right"><MemberRowActions orgSlug={ctx.org.slug} m={serialize({ id: m.id, roleId: m.roleId, departmentId: m.departmentId, clientId: m.clientId, jobTitle: m.jobTitle, weeklyCapacityHours: m.weeklyCapacityHours, status: m.status, user: { name: m.user.name } })} roles={roleOpts} departments={deptOpts} clients={clientOpts} isSelf={m.userId === ctx.userId} /></TD>
              </TR>
            ))}</TBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={MailPlus} />Pending invitations ({invites.length})</CardTitle></CardHeader>
        <CardContent className="p-0">
          {invites.length === 0 ? <p className="px-5 pb-5 text-sm text-muted-foreground">No pending invitations.</p> : (
            <Table><THead><TR><TH>Email</TH><TH>Role</TH><TH>Sent</TH><TH>Expires</TH><TH /></TR></THead>
              <TBody>{invites.map((i) => <TR key={i.id}><TD className="text-sm">{i.email}</TD><TD className="text-sm">{i.role.name}</TD><TD className="text-xs">{fmtDate(i.createdAt)}</TD><TD className="text-xs">{fmtDate(i.expiresAt)}</TD><TD className="text-right"><RevokeInvite orgSlug={ctx.org.slug} id={i.id} /></TD></TR>)}</TBody></Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
