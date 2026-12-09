import Link from "next/link";
import { cookies } from "next/headers";
import { requireUser, SESSION_COOKIE } from "@/lib/auth/session";
import { sha256 } from "@/lib/auth/crypto";
import { prisma } from "@/lib/db";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProfileForm, PasswordForm, RevokeSession, MfaCard } from "./client";
import { Alert } from "@/components/ui/misc";
import { fmtDateTime } from "@/lib/utils";
import { ArrowLeft } from "lucide-react";

export const metadata = { title: "Account" };

export default async function AccountPage({ searchParams }) {
  const sp = await searchParams;
  const user = await requireUser();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const current = token ? sha256(token) : null;
  const sessions = await prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } });
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <Link href="/orgs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Back to workspaces</Link>
      <h1 className="text-2xl font-semibold">Profile &amp; security</h1>
      {sp?.mfa === "required" && !user.mfaEnabledAt && <Alert tone="amber" title="Two-factor authentication required">Your organization requires two-factor authentication. Set it up below to continue.</Alert>}
      <Card>
        <CardHeader><CardTitle>Profile</CardTitle><CardDescription>{user.email} {user.emailVerifiedAt ? <Badge tone="green">Verified</Badge> : <Link href="/verify-email" className="text-primary underline">Verify email</Link>}</CardDescription></CardHeader>
        <CardContent><ProfileForm user={{ name: user.name, title: user.title || "", phone: user.phone || "", timezone: user.timezone }} /></CardContent>
      </Card>
      <Card id="mfa">
        <CardHeader><CardTitle>Two-factor authentication</CardTitle><CardDescription>Codes from an authenticator app. No SMS or paid service is used.</CardDescription></CardHeader>
        <CardContent><MfaCard enabled={!!user.mfaEnabledAt} recoveryLeft={user.mfaRecoveryCodes.length} /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Change password</CardTitle><CardDescription>Other sessions are signed out when you change your password.</CardDescription></CardHeader>
        <CardContent><PasswordForm /></CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Active sessions</CardTitle><CardDescription>Devices currently signed in to your account.</CardDescription></CardHeader>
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
  );
}
