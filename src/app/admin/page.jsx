import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { platformStats, listOrganizations, listUsers } from "@/server/admin";
import { Stat, PageHeader } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { AdminToggle } from "./client";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "Platform admin" };

export default async function AdminPage({ searchParams }) {
  const user = await requireUser();
  if (!user.isSuperAdmin) notFound();
  const { q } = await searchParams;
  const [stats, orgs, users] = await Promise.all([platformStats(user), listOrganizations(user), listUsers(user, q)]);
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10">
      <Link href="/orgs" className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> Workspaces</Link>
      <PageHeader title="Platform administration" description="Manage tenants and accounts. Tenant business data is only visible to organization members." />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat label="Organizations" value={stats.orgs} /><Stat label="Users" value={stats.users} /><Stat label="Projects" value={stats.projects} /><Stat label="Tasks" value={stats.tasks} /><Stat label="Active sessions" value={stats.activeSessions} />
      </div>
      <section>
        <h2 className="mb-3 font-semibold">Organizations</h2>
        <Table>
          <THead><TR><TH>Name</TH><TH>Slug</TH><TH>Members</TH><TH>Projects</TH><TH>Created</TH><TH>Status</TH><TH /></TR></THead>
          <TBody>
            {orgs.map((o) => (
              <TR key={o.id}>
                <TD className="font-medium">{o.name}</TD><TD className="text-muted-foreground">{o.slug}</TD><TD>{o._count.memberships}</TD><TD>{o._count.projects}</TD><TD>{fmtDate(o.createdAt)}</TD>
                <TD>{o.suspendedAt ? <Badge tone="red">Suspended</Badge> : <Badge tone="green">Active</Badge>}</TD>
                <TD className="text-right"><AdminToggle kind="org" id={o.id} value={!o.suspendedAt} label={o.suspendedAt ? "Reactivate" : "Suspend"} /></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </section>
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Users</h2>
          <form><input name="q" defaultValue={q} placeholder="Search users…" className="h-8 rounded-md border px-2 text-sm" /></form>
        </div>
        <Table>
          <THead><TR><TH>Name</TH><TH>Email</TH><TH>Orgs</TH><TH>Last login</TH><TH>Flags</TH><TH /></TR></THead>
          <TBody>
            {users.map((u) => (
              <TR key={u.id}>
                <TD className="font-medium">{u.name}</TD><TD>{u.email}</TD><TD>{u._count.memberships}</TD><TD>{fmtDateTime(u.lastLoginAt)}</TD>
                <TD className="space-x-1">{u.isSuperAdmin && <Badge tone="purple">Super admin</Badge>}{u.disabledAt && <Badge tone="red">Disabled</Badge>}{!u.emailVerifiedAt && <Badge>Unverified</Badge>}</TD>
                <TD className="space-x-2 text-right whitespace-nowrap">
                  <AdminToggle kind="user" id={u.id} value={!u.disabledAt} label={u.disabledAt ? "Enable" : "Disable"} />
                  <AdminToggle kind="super" id={u.id} value={u.isSuperAdmin} label={u.isSuperAdmin ? "Revoke admin" : "Make admin"} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </section>
    </div>
  );
}
