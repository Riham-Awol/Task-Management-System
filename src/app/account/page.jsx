import Link from "next/link";
import { cookies } from "next/headers";
import { requireUser, SESSION_COOKIE } from "@/lib/auth/session";
import { sha256 } from "@/lib/auth/crypto";
import { prisma } from "@/lib/db";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProfileForm, PasswordForm, RevokeSession, MfaCard } from "./client";
import { Alert, Avatar, HeroBanner } from "@/components/ui/misc";
import { fmtDateTime } from "@/lib/utils";
import { ArrowLeft, UserRound, Fingerprint, KeyRound, MonitorSmartphone } from "lucide-react";

export const metadata = { title: "Account" };

export default async function AccountPage({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const current = token ? sha256(token) : null;
  const sessions = await prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } });
  return (
    <div className="min-h-screen bg-background px-3 py-5 sm:px-5">
    <div className="app-enter mx-auto max-w-4xl space-y-6">
      <HeroBanner
        eyebrow="Account"
        title="Profile &"
        highlight="security."
        description="Your personal details, sign-in protection and the devices signed in to your account."
        actions={<Link href="/orgs" className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/5 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/10"><ArrowLeft className="size-4" /> Back to workspaces</Link>}
      >
        <div className="flex flex-wrap items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
          <Avatar name={user.name} color={user.avatarColor} size={52} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-semibold">{user.name}</div>
            <div className="truncate text-sm text-white/65">{user.email}</div>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className={`rounded-full px-3 py-1 font-medium ${user.emailVerifiedAt ? "bg-[#0aac23]/20 text-[#7be08c]" : "bg-amber-400/20 text-amber-200"}`}>{user.emailVerifiedAt ? "Email verified" : "Email not verified"}</span>
            <span className={`rounded-full px-3 py-1 font-medium ${user.mfaEnabledAt ? "bg-[#0aac23]/20 text-[#7be08c]" : "bg-white/10 text-white/70"}`}>{user.mfaEnabledAt ? "Two-factor on" : "Two-factor off"}</span>
            <span className="rounded-full bg-white/10 px-3 py-1 font-medium text-white/70">{sessions.length} active session{sessions.length === 1 ? "" : "s"}</span>
          </div>
        </div>
      </HeroBanner>
      {sp?.mfa === "required" && !user.mfaEnabledAt && <Alert tone="amber" title="Two-factor authentication required">Your organization requires two-factor authentication. Set it up below to continue.</Alert>}
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-3"><TitleIcon icon={UserRound} />Profile</CardTitle><CardDescription>{user.email} {user.emailVerifiedAt ? <Badge tone="green">Verified</Badge> : <Link href="/verify-email" className="text-primary underline">Verify email</Link>}</CardDescription></CardHeader>
        <CardContent><ProfileForm user={{ name: user.name, title: user.title || "", phone: user.phone || "", timezone: user.timezone }} /></CardContent>
      </Card>
      <Card id="mfa">
        <CardHeader><CardTitle className="flex items-center gap-3"><TitleIcon icon={Fingerprint} />Two-factor authentication</CardTitle><CardDescription>Codes from an authenticator app. No SMS or paid service is used.</CardDescription></CardHeader>
        <CardContent><MfaCard enabled={!!user.mfaEnabledAt} recoveryLeft={user.mfaRecoveryCodes.length} /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-3"><TitleIcon icon={KeyRound} />Change password</CardTitle><CardDescription>Other sessions are signed out when you change your password.</CardDescription></CardHeader>
        <CardContent><PasswordForm /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-3"><TitleIcon icon={MonitorSmartphone} />Active sessions</CardTitle><CardDescription>Devices currently signed in to your account.</CardDescription></CardHeader>
        <CardContent className="divide-y">
          {sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium">{s.userAgent || "Unknown device"}</p>
                <p className="text-xs text-muted-foreground">IP {s.ip || "—"} · last active {fmtDateTime(s.lastSeenAt)}</p>
              </div>
              {s.tokenHash === current ? <Badge tone="green">This device</Badge> : <RevokeSession id={s.id} />}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
    </div>
  );
}

function TitleIcon({ icon: Icon }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-linear-to-br from-primary to-[#a33a5e] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"><Icon className="size-4" /></span>;
}
