import Link from "next/link";
import { getInvitation } from "@/server/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { Alert } from "@/components/ui/misc";
import { RegisterForm, LoginForm } from "../../auth-forms";
import { AcceptInvite } from "./accept";

export const metadata = { title: "Invitation" };

export default async function InvitePage({ params }) {
  const { token } = await params;
  const inv = await getInvitation(token);
  const user = await getCurrentUser();
  if (!inv) return <Alert tone="red" title="Invitation unavailable">This invitation is invalid, was revoked, or has expired. Ask your administrator for a new one.</Alert>;
  const { prisma } = await import("@/lib/db");
  const existing = await prisma.user.findUnique({ where: { email: inv.email } });
  return (
    <div>
      <h1 className="text-center text-2xl font-bold tracking-tight text-navy sm:text-[1.75rem]">Join {inv.org.name}</h1>
      <p className="mt-1.5 text-center text-sm text-muted-foreground">You&apos;ve been invited as <b>{inv.role.name}</b> ({inv.email}).</p>
      <div className="mt-6">
        {user ? (
          user.email.toLowerCase() === inv.email.toLowerCase() ? <AcceptInvite token={token} /> : <Alert tone="amber">You are signed in as {user.email}. Sign out and sign in as {inv.email} to accept.</Alert>
        ) : existing ? (
          <><p className="mb-4 text-sm">Sign in to accept the invitation.</p><LoginForm inviteToken={token} email={inv.email} /></>
        ) : (
          <RegisterForm inviteToken={token} email={inv.email} />
        )}
      </div>
      <p className="mt-4 text-center text-sm"><Link href="/" className="text-primary hover:underline">TaskFlow home</Link></p>
    </div>
  );
}
