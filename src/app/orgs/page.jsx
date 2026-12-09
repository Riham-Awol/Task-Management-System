import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import { CreateOrgForm, SignOut } from "./client";
import { Building2, ChevronRight } from "lucide-react";

export const metadata = { title: "Your workspaces" };

export default async function OrgsPage({ searchParams }) {
  const user = await requireUser();
  const sp = await searchParams;
  const memberships = await prisma.membership.findMany({ where: { userId: user.id }, include: { org: true, role: true }, orderBy: { joinedAt: "asc" } });
  const pending = await prisma.invitation.findMany({ where: { email: user.email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, include: { org: true, role: true } });
  return (
    <div className="mx-auto max-w-2xl px-4 py-12">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-primary text-white">T</span> TaskFlow</div>
        <SignOut />
      </div>
      <h1 className="mt-10 text-2xl font-semibold">Hi {user.name.split(" ")[0]}, choose a workspace</h1>
      {sp.suspended && <Alert tone="red" className="mt-4">That organization is suspended. Contact the platform administrator.</Alert>}
      {!user.emailVerifiedAt && <Alert tone="blue" className="mt-4">Please verify your email address. <Link href="/verify-email" className="underline">Resend verification</Link></Alert>}
      <div className="mt-6 space-y-2">
        {memberships.map((m) => (
          <Link key={m.id} href={m.role.isClient ? `/portal/${m.org.slug}` : `/o/${m.org.slug}/dashboard`} className={m.status !== "ACTIVE" || m.org.suspendedAt ? "pointer-events-none opacity-50" : ""}>
            <Card className="flex items-center gap-3 p-4 transition hover:border-indigo-300 hover:shadow-sm">
              <span className="grid size-10 place-items-center rounded-lg text-white" style={{ background: m.org.primaryColor }}><Building2 className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{m.org.name}</p>
                <p className="text-xs text-muted-foreground">{m.role.name}{m.role.isClient ? " · client portal" : ""}</p>
              </div>
              {m.status !== "ACTIVE" && <Badge tone="red">Suspended</Badge>}
              {m.org.suspendedAt && <Badge tone="red">Org suspended</Badge>}
              <ChevronRight className="size-4 text-slate-400" />
            </Card>
          </Link>
        ))}
        {memberships.length === 0 && <p className="text-sm text-muted-foreground">You don&apos;t belong to any organization yet. Create one below or ask for an invitation.</p>}
      </div>
      {pending.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-semibold">Pending invitations</h2>
          <p className="text-xs text-muted-foreground">Open the link in your invitation email to join.</p>
          <ul className="mt-2 space-y-1 text-sm">{pending.map((p) => <li key={p.id}>{p.org.name} — {p.role.name}</li>)}</ul>
        </div>
      )}
      <Card className="mt-10 p-5">
        <h2 className="font-semibold">Create a new organization</h2>
        <p className="mb-4 text-sm text-muted-foreground">You&apos;ll be its owner. Default roles, statuses and expense categories are set up for you.</p>
        <CreateOrgForm />
      </Card>
    </div>
  );
}
