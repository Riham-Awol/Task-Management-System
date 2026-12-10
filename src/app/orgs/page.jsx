import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, CardIcon, HeroBanner } from "@/components/ui/misc";
import { CreateOrgForm, SignOut } from "./client";
import { ArrowUpRight, Building2, Mail, Plus, Shield, UserCircle } from "lucide-react";
import { fmtDate } from "@/lib/utils";

export const metadata = { title: "Your workspaces" };

const pill = "inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/5 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/10";

export default async function OrgsPage({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const [memberships, pending] = await Promise.all([
    prisma.membership.findMany({ where: { userId: user.id }, include: { org: true, role: true }, orderBy: { joinedAt: "asc" } }),
    prisma.invitation.findMany({ where: { email: user.email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, include: { org: true, role: true } }),
  ]);
  const first = user.name.split(" ")[0];
  return (
    <div className="min-h-screen bg-background px-3 py-5 sm:px-6">
      <div className="app-enter mx-auto max-w-6xl space-y-6">
        <HeroBanner
          eyebrow={<Link href="/" className="inline-flex items-center gap-2 text-sm normal-case tracking-normal text-white"><span className="grid size-7 place-items-center rounded-lg bg-linear-to-br from-primary to-[#a33a5e] text-xs font-bold">T</span><span className="font-bold">Task<span className="text-[#e58aa4]">Flow</span></span></Link>}
          title={`Hi ${first},`}
          highlight={memberships.length ? "pick a workspace." : "welcome to TaskFlow."}
          description={memberships.length ? `You belong to ${memberships.length} workspace${memberships.length === 1 ? "" : "s"}. Open one to get to its projects, tasks and finances.` : "You don't belong to any workspace yet. Create one below or open the link in an invitation email."}
          actions={<>
            {user.isSuperAdmin && <Link href="/admin" className={pill}><Shield className="size-4" /> Platform admin</Link>}
            <Link href="/account" className={pill}><UserCircle className="size-4" /> Account</Link>
            <SignOut className="h-9 rounded-full px-4 text-white/80 hover:bg-white/10 hover:text-white" />
          </>}
        />

        {sp.suspended && <Alert tone="red">That organization is suspended. Contact the platform administrator.</Alert>}
        {!user.emailVerifiedAt && <Alert tone="blue">Please verify your email address. <Link href="/verify-email" className="underline">Resend verification</Link></Alert>}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-6">
            {memberships.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {memberships.map((m) => {
                  const blocked = m.status !== "ACTIVE" || !!m.org.suspendedAt;
                  const href = m.role.isClient ? `/portal/${m.org.slug}` : `/o/${m.org.slug}/dashboard`;
                  const body = (
                    <div className={`group relative flex h-full flex-col overflow-hidden rounded-3xl border border-white bg-white p-5 shadow-[0_2px_4px_rgba(23,43,69,0.04),0_20px_40px_-30px_rgba(23,43,69,0.35)] transition duration-300 ${blocked ? "opacity-60" : "hover:-translate-y-1 hover:shadow-[0_2px_4px_rgba(23,43,69,0.04),0_30px_50px_-30px_rgba(23,43,69,0.5)]"}`}>
                      <span className="pointer-events-none absolute -right-10 -top-12 size-32 rounded-full opacity-[0.12] transition-transform duration-500 group-hover:scale-125" style={{ background: m.org.primaryColor }} aria-hidden />
                      <div className="relative flex items-start justify-between gap-3">
                        {m.org.logoUrl
                          ? <img src={m.org.logoUrl} alt="" className="size-12 rounded-2xl border bg-white object-contain" />
                          : <span className="grid size-12 place-items-center rounded-2xl text-lg font-bold text-white shadow-md" style={{ background: m.org.primaryColor }}>{m.org.name[0]}</span>}
                        {!blocked && <span className="grid size-8 place-items-center rounded-full bg-navy text-white transition group-hover:rotate-45" aria-hidden><ArrowUpRight className="size-4" /></span>}
                      </div>
                      <div className="relative mt-5 min-w-0">
                        <p className="truncate text-lg font-semibold text-navy">{m.org.name}</p>
                        <p className="text-sm text-muted-foreground">{m.role.name}</p>
                      </div>
                      <div className="relative mt-4 flex flex-wrap items-center gap-1.5">
                        {m.role.isClient && <Badge tone="blue">Client portal</Badge>}
                        {m.org.isDemo && <Badge tone="amber">Demo data</Badge>}
                        {m.status !== "ACTIVE" && <Badge tone="red">Access suspended</Badge>}
                        {m.org.suspendedAt && <Badge tone="red">Org suspended</Badge>}
                        <span className="ml-auto text-xs text-muted-foreground">Joined {fmtDate(m.joinedAt)}</span>
                      </div>
                    </div>
                  );
                  return blocked
                    ? <div key={m.id} aria-disabled="true">{body}</div>
                    : <Link key={m.id} href={href} className="block h-full rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{body}</Link>;
                })}
              </div>
            ) : (
              <div className="grid place-items-center rounded-3xl border-2 border-dashed border-navy/10 px-6 py-12 text-center">
                <span className="grid size-12 place-items-center rounded-2xl bg-navy/[0.06] text-navy"><Building2 className="size-6" /></span>
                <p className="mt-4 font-semibold text-navy">No workspaces yet</p>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">Create an organization with the form, or ask a teammate to invite you to theirs.</p>
              </div>
            )}

            {pending.length > 0 && (
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={Mail} />Pending invitations</CardTitle><CardDescription>Open the link in your invitation email to join.</CardDescription></CardHeader>
                <CardContent className="space-y-2">
                  {pending.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 rounded-2xl border border-navy/[0.06] p-3 text-sm">
                      <span className="grid size-9 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: p.org.primaryColor }}>{p.org.name[0]}</span>
                      <div className="min-w-0 flex-1"><p className="truncate font-medium text-navy">{p.org.name}</p><p className="text-xs text-muted-foreground">{p.role.name} · expires {fmtDate(p.expiresAt)}</p></div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>

          <Card className="lg:sticky lg:top-6">
            <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={Plus} />Create a new organization</CardTitle><CardDescription>You&apos;ll be its owner. Default roles, statuses and expense categories are set up for you.</CardDescription></CardHeader>
            <CardContent><CreateOrgForm /></CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
