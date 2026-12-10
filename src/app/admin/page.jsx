import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2, Search, ShieldCheck, Users } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { platformStats, listOrganizations, listUsers } from "@/server/admin";
import { Avatar, CardIcon, HeroBanner, HeroStat } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { AdminToggle } from "./client";

export const metadata = { title: "Platform admin" };

function SectionHeader({ icon, title, count, children }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-3 text-base font-semibold text-navy">
        <CardIcon icon={icon} />
        {title}
        <span className="rounded-full bg-navy/[0.06] px-2 py-0.5 text-xs font-medium tabular-nums text-navy/70">{count}</span>
      </h2>
      {children}
    </div>
  );
}

export default async function AdminPage({ searchParams }) {
  const user = await requireUser();
  if (!user.isSuperAdmin) notFound();
  const { q } = await searchParams;
  const [stats, orgs, users] = await Promise.all([platformStats(user), listOrganizations(user), listUsers(user, q)]);
  const suspended = orgs.filter((o) => o.suspendedAt).length;
  return (
    <div className="min-h-screen bg-background px-3 py-5 sm:px-6">
      <div className="app-enter mx-auto max-w-6xl space-y-8">
        <HeroBanner
          eyebrow="Platform administration"
          title="Tenants &"
          highlight="accounts."
          description="Suspend organizations, disable accounts and manage super admins. Tenant business data stays visible only to each organization's members."
          actions={<Link href="/orgs" className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/5 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/10"><ArrowLeft className="size-4" /> Workspaces</Link>}
        >
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-5">
            <HeroStat label="Organizations" value={stats.orgs} hint={suspended ? `${suspended} suspended` : "All active"} highlight />
            <HeroStat label="Users" value={stats.users} />
            <HeroStat label="Projects" value={stats.projects} />
            <HeroStat label="Tasks" value={stats.tasks} />
            <div className="col-span-2 md:col-span-1"><HeroStat label="Active sessions" value={stats.activeSessions} /></div>
          </div>
        </HeroBanner>

        <section>
          <SectionHeader icon={Building2} title="Organizations" count={orgs.length} />
          <Table>
            <THead><TR><TH>Organization</TH><TH>Members</TH><TH>Projects</TH><TH>Currency</TH><TH>Created</TH><TH>Status</TH><TH /></TR></THead>
            <TBody>
              {orgs.map((o) => (
                <TR key={o.id}>
                  <TD>
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: o.primaryColor }}>{o.name[0]}</span>
                      <div className="min-w-0 whitespace-nowrap"><div className="font-medium text-navy">{o.name}</div><div className="text-xs text-muted-foreground">{o.slug}</div></div>
                    </div>
                  </TD>
                  <TD className="tabular-nums">{o._count.memberships}</TD><TD className="tabular-nums">{o._count.projects}</TD><TD>{o.baseCurrency}</TD><TD>{fmtDate(o.createdAt)}</TD>
                  <TD>{o.suspendedAt ? <Badge tone="red">Suspended</Badge> : <Badge tone="green">Active</Badge>}</TD>
                  <TD className="text-right"><AdminToggle kind="org" id={o.id} value={!o.suspendedAt} label={o.suspendedAt ? "Reactivate" : "Suspend"} /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </section>

        <section>
          <SectionHeader icon={Users} title="Users" count={users.length}>
            <form className="relative w-full sm:w-72" role="search">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input name="q" defaultValue={q} placeholder="Search by name or email…" aria-label="Search users" className="h-10 w-full rounded-full border border-navy/10 bg-white pl-9 pr-4 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30" />
            </form>
          </SectionHeader>
          <Table>
            <THead><TR><TH>User</TH><TH>Orgs</TH><TH>Last login</TH><TH>Flags</TH><TH /></TR></THead>
            <TBody>
              {users.map((u) => (
                <TR key={u.id}>
                  <TD>
                    <div className="flex items-center gap-3">
                      <Avatar name={u.name} color={u.avatarColor} size={32} />
                      <div className="min-w-0 whitespace-nowrap"><div className="font-medium text-navy">{u.name}</div><div className="text-xs text-muted-foreground">{u.email}</div></div>
                    </div>
                  </TD>
                  <TD className="tabular-nums">{u._count.memberships}</TD><TD>{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : <span className="text-muted-foreground">Never</span>}</TD>
                  <TD><div className="flex flex-wrap gap-1">{u.isSuperAdmin && <Badge tone="purple"><ShieldCheck className="mr-1 inline size-3" />Super admin</Badge>}{u.disabledAt && <Badge tone="red">Disabled</Badge>}{!u.emailVerifiedAt && <Badge>Unverified</Badge>}</div></TD>
                  <TD className="space-x-2 whitespace-nowrap text-right">
                    <AdminToggle kind="user" id={u.id} value={!u.disabledAt} label={u.disabledAt ? "Enable" : "Disable"} />
                    <AdminToggle kind="super" id={u.id} value={u.isSuperAdmin} label={u.isSuperAdmin ? "Revoke admin" : "Make admin"} />
                  </TD>
                </TR>
              ))}
              {!users.length && <TR><TD colSpan={5} className="py-10 text-center text-muted-foreground">No users match “{q}”.</TD></TR>}
            </TBody>
          </Table>
        </section>
      </div>
    </div>
  );
}
