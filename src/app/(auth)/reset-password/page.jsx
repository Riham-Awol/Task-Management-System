import Link from "next/link";
import { Link2Off, LockKeyhole } from "lucide-react";
import { peekResetToken } from "@/server/auth";
import { ResetForm } from "../auth-forms";
import { StatusPanel, authPrimaryBtn, authOutlineBtn } from "../dark-panel";

export const metadata = { title: "Set new password" };

const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

export default async function ResetPage({ searchParams }) {
  const { token } = await searchParams;
  const link = await peekResetToken(token);

  if (!link) {
    return (
      <div>
        <StatusPanel icon={Link2Off} tone="bad" eyebrow="Account recovery" title="This link" highlight="no longer works.">
          {token ? "Reset links work once and expire after an hour." : "This reset link is missing its token."} Request a new one and use the latest email.
        </StatusPanel>
        <div className="mt-5 space-y-2">
          <Link href="/forgot-password" className={authPrimaryBtn}>Request a new link</Link>
          <Link href="/login" className={authOutlineBtn}>Back to sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <StatusPanel icon={LockKeyhole} eyebrow="Account recovery" title="Choose a new" highlight="password.">
        For <b className="font-semibold text-white">{link.email}</b>. This link expires at {timeFmt.format(link.expiresAt)}. Saving signs you out on every device.
      </StatusPanel>
      <div className="mt-5"><ResetForm token={token} /></div>
      <p className="mt-4 text-center text-sm"><Link className="text-primary hover:underline" href="/login">Back to sign in</Link></p>
    </div>
  );
}
