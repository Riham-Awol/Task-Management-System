import Link from "next/link";
import { CircleAlert, MailCheck, MailQuestion, Send } from "lucide-react";
import { verifyEmail } from "@/server/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { DarkPanel } from "../dark-panel";
import { ResendVerification } from "./resend";

export const metadata = { title: "Verify email" };

const primaryBtn = "inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-white shadow-[0_10px_24px_-10px_rgba(118,36,63,0.8)] transition hover:brightness-110";
const outlineBtn = "inline-flex h-11 w-full items-center justify-center rounded-full border px-5 text-sm font-medium text-navy transition hover:bg-slate-50";

function Panel({ icon: Icon, tone = "brand", eyebrow = "Email verification", title, highlight, children }) {
  const ring = tone === "good" ? "text-[#7be08c]" : tone === "bad" ? "text-[#ff9aa8]" : "text-[#e58aa4]";
  return (
    <DarkPanel>
      <span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/[0.08]"><Icon className={`size-5 ${ring}`} /></span>
      <div className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#e58aa4]">{eyebrow}</div>
      <h1 className="mt-1 text-2xl font-bold leading-tight tracking-tight">{title} {highlight && <span className="lp-gradient-text">{highlight}</span>}</h1>
      <div className="mt-2 text-sm text-white/65">{children}</div>
    </DarkPanel>
  );
}

export default async function VerifyPage({ searchParams }) {
  const { token } = await searchParams;
  let result = null;
  if (token) {
    try {
      await verifyEmail(token);
      result = "ok";
    } catch (e) {
      result = e.message;
    }
  }
  const user = await getCurrentUser();
  const unverified = user && !user.emailVerifiedAt;
  const next = user ? "/orgs" : "/login";

  let panel;
  if (result === "ok") {
    panel = <Panel icon={MailCheck} tone="good" title="You're" highlight="verified.">Thanks! Your email address is confirmed{user ? "" : ". Sign in to continue"}.</Panel>;
  } else if (result) {
    panel = <Panel icon={CircleAlert} tone="bad" title="That link" highlight="didn't work.">{result}{unverified ? " You can send yourself a new one below." : ""}</Panel>;
  } else if (unverified) {
    panel = <Panel icon={Send} title="Check your" highlight="inbox.">We sent a verification link to <b className="font-semibold text-white">{user.email}</b>. Open it on any device to confirm your address.</Panel>;
  } else if (user) {
    panel = <Panel icon={MailCheck} tone="good" title="Already" highlight="verified.">Your email address <b className="font-semibold text-white">{user.email}</b> is confirmed. Nothing else to do.</Panel>;
  } else {
    panel = <Panel icon={MailQuestion} title="Verify your" highlight="email.">Open the link from your verification email, or sign in to send a new one.</Panel>;
  }

  return (
    <div>
      {panel}
      <div className="mt-5 space-y-2">
        {unverified && result !== "ok" && <ResendVerification />}
        <Link className={unverified && result !== "ok" ? outlineBtn : primaryBtn} href={next}>{user ? "Continue to workspaces" : "Sign in"}</Link>
        {unverified && result !== "ok" && <p className="pt-1 text-center text-xs text-muted-foreground">Can&apos;t find it? Check your spam folder. Links expire after 48 hours.</p>}
      </div>
    </div>
  );
}
