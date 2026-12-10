import Link from "next/link";
import { cookies } from "next/headers";
import { requireUser, SESSION_COOKIE } from "@/lib/auth/session";
import { sha256 } from "@/lib/auth/crypto";
import { prisma } from "@/lib/db";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProfileForm, PasswordForm, RevokeSession, MfaCard } from "./client";
import { Alert, Avatar, CardIcon, HeroBanner, HeroStat } from "@/components/ui/misc";
import { fmtDate, fmtDateTime } from "@/lib/utils";
import { ArrowLeft, UserRound, Fingerprint, KeyRound, MonitorSmartphone, Monitor, Smartphone } from "lucide-react";

export const metadata = { title: "Account" };

export default async function AccountPage({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const current = token ? sha256(token) : null;
  const [sessions, workspaces] = await Promise.all([
    prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } }),
    prisma.membership.count({ where: { userId: user.id, status: "ACTIVE" } }),
  ]);
  const others = sessions.filter((s) => s.tokenHash !== current).length;
  return (
    <div className="min-h-screen bg-background px-3 py-5 sm:px-6">
    <div className="app-enter mx-auto max-w-6xl space-y-6">
      <HeroBanner
        eyebrow="Account"
        title="Profile &"
        highlight="security."
        description="Your personal details, sign-in protection and the devices signed in to your account."
        actions={<Link href="/orgs" className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/5 px-4 text-sm font-medium text-white backdrop-blur transition hover:bg-white/10"><ArrowLeft className="size-4" /> Back to workspaces</Link>}
      >
        <div className="mb-4 flex flex-wrap items-center gap-4 rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
          <Avatar name={user.name} color={user.avatarColor} size={52} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-semibold">{user.name}</div>
            <div className="truncate text-sm text-white/65">{user.email}{user.title ? ` · ${user.title}` : ""}</div>
          </div>
          <div className="w-full text-xs text-white/55 sm:w-auto">Member since {fmtDate(user.createdAt)}</div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
          <HeroStat label="Workspaces" value={workspaces} hint="Organizations you belong to" href="/orgs" highlight />
          <HeroStat label="Two-factor" value={user.mfaEnabledAt ? "On" : "Off"} hint={user.mfaEnabledAt ? `${user.mfaRecoveryCodes.length} recovery codes left` : "Recommended — set it up below"} href="#mfa" />
          <HeroStat label="Active sessions" value={sessions.length} hint={others ? `${others} on other devices` : "Only this device"} href="#sessions" />
          <HeroStat label="Email" value={user.emailVerifiedAt ? "Verified" : "Pending"} hint={user.emailVerifiedAt ? `Since ${fmtDate(user.emailVerifiedAt)}` : "Check your inbox"} href={user.emailVerifiedAt ? undefined : "/verify-email"} />
        </div>
      </HeroBanner>
      {sp?.mfa === "required" && !user.mfaEnabledAt && <Alert tone="amber" title="Two-factor authentication required">Your organization requires two-factor authentication. Set it up below to continue.</Alert>}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={UserRound} />Profile</CardTitle><CardDescription>{user.email} {user.emailVerifiedAt ? <Badge tone="green">Verified</Badge> : <Link href="/verify-email" className="text-primary underline">Verify email</Link>}</CardDescription></CardHeader>
            <CardContent><ProfileForm user={{ name: user.name, title: user.title || "", phone: user.phone || "", timezone: user.timezone }} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={KeyRound} />Change password</CardTitle><CardDescription>Other sessions are signed out when you change your password.</CardDescription></CardHeader>
            <CardContent><PasswordForm /></CardContent>
          </Card>
        </div>
        <div className="min-w-0 space-y-6">
          <Card id="mfa" className="scroll-mt-6">
            <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={Fingerprint} />Two-factor authentication</CardTitle><CardDescription>Codes from an authenticator app. No SMS or paid service is used.</CardDescription></CardHeader>
            <CardContent><MfaCard enabled={!!user.mfaEnabledAt} recoveryLeft={user.mfaRecoveryCodes.length} /></CardContent>
          </Card>
          <Card id="sessions" className="scroll-mt-6">
            <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={MonitorSmartphone} />Active sessions <span className="rounded-full bg-navy/[0.06] px-2 py-0.5 text-xs font-medium tabular-nums text-navy/70">{sessions.length}</span></CardTitle><CardDescription>Devices currently signed in to your account.</CardDescription></CardHeader>
            <CardContent className="max-h-[28rem] space-y-2 overflow-y-auto scrollbar-thin">
              {sessions.map((s) => {
                const d = describeDevice(s.userAgent);
                const Icon = d.mobile ? Smartphone : Monitor;
                const mine = s.tokenHash === current;
                return (
                  <div key={s.id} className={`flex items-center gap-3 rounded-2xl border p-3 text-sm ${mine ? "border-primary/20 bg-primary/[0.04]" : "border-navy/[0.06]"}`}>
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-navy/[0.06] text-navy"><Icon className="size-5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-navy" title={s.userAgent || undefined}>{d.label}</p>
                      <p className="truncate text-xs text-muted-foreground">IP {s.ip || "—"} · last active {fmtDateTime(s.lastSeenAt)}</p>
                    </div>
                    {mine ? <Badge tone="green">This device</Badge> : <RevokeSession id={s.id} />}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
    </div>
  );
}

/** Turn a user-agent string into "Chrome on Windows"; the raw string stays in the tooltip. */
function describeDevice(ua) {
  if (!ua) return { label: "Unknown device", mobile: false };
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\/|Chromium\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : null;
  const mobile = /Mobi|iPhone|Android/.test(ua);
  if (!browser && !os) return { label: ua.length > 60 ? `${ua.slice(0, 60)}…` : ua, mobile };
  return { label: [browser || "Browser", os && `on ${os}`].filter(Boolean).join(" "), mobile };
}
