import Link from "next/link";
import { Clock, Link2Off, Mail, UserRound } from "lucide-react";
import { getInvitation } from "@/server/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { fmtDate } from "@/lib/utils";
import { RegisterForm, LoginForm } from "../../auth-forms";
import { AcceptInvite, SwitchAccount } from "./accept";

export const metadata = { title: "Invitation" };

/** Compact dark panel in the landing style: navy, brand glow, grid floor. */
function DarkPanel({ children }) {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-[#0e1a2b] p-5 text-white shadow-[0_24px_50px_-28px_rgba(14,26,43,0.8)]">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
        <div className="lp-pulse absolute -left-16 -top-20 size-56 rounded-full bg-primary/50 blur-[70px]" />
        <div className="lp-pulse absolute -right-16 top-6 size-48 rounded-full bg-[#2b4466]/70 blur-[70px] [animation-delay:-2s]" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 [perspective:400px]">
          <div className="lp-grid absolute inset-x-[-50%] bottom-[-20%] h-[170%] origin-bottom [transform:rotateX(62deg)]" />
        </div>
      </div>
      {children}
    </section>
  );
}

export default async function InvitePage({ params }) {
  const { token } = await params;
  const inv = await getInvitation(token);
  const user = await getCurrentUser();

  if (!inv) {
    return (
      <div>
        <DarkPanel>
          <span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/[0.08]"><Link2Off className="size-5 text-[#e58aa4]" /></span>
          <div className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#e58aa4]">Invitation</div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">This link <span className="lp-gradient-text">no longer works.</span></h1>
          <p className="mt-2 text-sm text-white/65">The invitation is invalid, was revoked, has expired or was already used. Ask your administrator to send a new one.</p>
        </DarkPanel>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <Link href="/login" className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-white shadow-[0_10px_24px_-10px_rgba(118,36,63,0.8)] transition hover:brightness-110">Sign in</Link>
          <Link href="/" className="inline-flex h-11 items-center justify-center rounded-full border px-5 text-sm font-medium text-navy transition hover:bg-slate-50">TaskFlow home</Link>
        </div>
      </div>
    );
  }

  const [existing, inviter] = await Promise.all([
    prisma.user.findUnique({ where: { email: inv.email }, select: { id: true } }),
    prisma.user.findUnique({ where: { id: inv.invitedById }, select: { name: true } }),
  ]);
  const signedInAsInvitee = user && user.email.toLowerCase() === inv.email.toLowerCase();

  return (
    <div>
      <DarkPanel>
        <div className="flex items-center gap-3">
          {inv.org.logoUrl
            ? <img src={inv.org.logoUrl} alt="" className="size-11 rounded-2xl bg-white object-contain" />
            : <span className="grid size-11 shrink-0 place-items-center rounded-2xl text-lg font-bold shadow-lg" style={{ background: inv.org.primaryColor }}>{inv.org.name[0]}</span>}
          <div className="min-w-0">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e58aa4]">You&apos;re invited</div>
            <h1 className="text-xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-2xl">Join <span className="lp-gradient-text">{inv.org.name}</span></h1>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-linear-to-r from-primary to-[#a33a5e] px-3 py-1 font-medium">{inv.role.name}{inv.role.isClient ? " · client portal" : ""}</span>
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.08] px-3 py-1 text-white/80"><Mail className="size-3.5 shrink-0" /><span className="truncate">{inv.email}</span></span>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/55">
          {inviter && <span className="inline-flex items-center gap-1.5"><UserRound className="size-3.5" />Invited by {inviter.name}</span>}
          <span className="inline-flex items-center gap-1.5"><Clock className="size-3.5" />Expires {fmtDate(inv.expiresAt)}</span>
        </div>
      </DarkPanel>

      <div className="mt-5">
        {signedInAsInvitee ? (
          <>
            <p className="mb-3 text-center text-sm text-muted-foreground">Signed in as <b className="text-navy">{user.email}</b></p>
            <AcceptInvite token={token} />
          </>
        ) : user ? (
          <>
            <div className="mb-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              You&apos;re signed in as <b>{user.email}</b>. This invitation is for <b>{inv.email}</b>, so sign in with that account to accept it.
            </div>
            <SwitchAccount token={token} />
          </>
        ) : existing ? (
          <>
            <p className="mb-3 text-sm text-muted-foreground">You already have a TaskFlow account. Sign in to accept.</p>
            <LoginForm inviteToken={token} email={inv.email} />
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-muted-foreground">Create your account to accept. It takes a few seconds.</p>
            <RegisterForm inviteToken={token} email={inv.email} />
          </>
        )}
      </div>
    </div>
  );
}
