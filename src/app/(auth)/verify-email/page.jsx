import Link from "next/link";
import { CircleAlert, MailCheck, MailQuestion, Send } from "lucide-react";
import { verifyEmail } from "@/server/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { StatusPanel, authPrimaryBtn as primaryBtn, authOutlineBtn as outlineBtn } from "../dark-panel";
import { ResendVerification } from "./resend";

export const metadata = { title: "Verify email" };

function Panel(props) {
  return <StatusPanel eyebrow="Email verification" {...props} />;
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
