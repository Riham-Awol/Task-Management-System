"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EntityForm } from "@/components/forms/entity-form";
import { Alert } from "@/components/ui/misc";
import { KeyRound, MailCheck } from "lucide-react";
import { StatusPanel, authPrimaryBtn } from "./dark-panel";
import { loginAction, mfaLoginAction, registerAction, forgotPasswordAction, resetPasswordAction } from "@/server/actions/auth";
import { loginSchema, mfaCodeSchema, registerSchema, forgotSchema, resetSchema } from "@/lib/validation";

export function LoginForm({ next, inviteToken, email }) {
  const router = useRouter();
  const [challenge, setChallenge] = useState(null);
  if (challenge) {
    return (
      <div className="space-y-3">
        <Alert tone="blue" title="Two-factor authentication">Enter the 6-digit code from your authenticator app, or one of your recovery codes.</Alert>
        <EntityForm
          variant="auth"
          schema={mfaCodeSchema}
          defaultValues={{ code: "", next: challenge.next, inviteToken: challenge.inviteToken }}
          fields={[{ name: "code", label: "Authentication code", col: 2, autoComplete: "one-time-code", placeholder: "Authentication code (123456)" }]}
          action={mfaLoginAction}
          submitLabel="Verify"
          successMessage={null}
          onSuccess={(d) => router.push(d.redirect)}
        />
        <button type="button" className="text-sm text-muted-foreground underline" onClick={() => setChallenge(null)}>Use a different account</button>
      </div>
    );
  }
  return (
    <EntityForm
          variant="auth"
      schema={loginSchema}
      defaultValues={{ email: email || "", password: "", next, inviteToken }}
      fields={[
        { name: "email", label: "Email", type: "email", col: 2, autoComplete: "email" },
        { name: "password", label: "Password", type: "password", col: 2, autoComplete: "current-password" },
      ]}
      action={loginAction}
      afterFields={<div className="-mt-1 text-right"><Link href="/forgot-password" className="text-xs font-medium text-muted-foreground hover:text-primary">Forgot password?</Link></div>}
      submitLabel="Log in"
      successMessage={null}
      onSuccess={(d) => (d.mfa ? setChallenge(d) : router.push(d.redirect))}
    />
  );
}

export function RegisterForm({ inviteToken, email, orgName }) {
  const router = useRouter();
  return (
    <EntityForm
          variant="auth"
      schema={registerSchema}
      defaultValues={{ name: "", email: email || "", password: "", orgName: inviteToken ? "" : orgName || "", inviteToken }}
      fields={[
        { name: "name", label: "Full name", col: 2, autoComplete: "name" },
        { name: "email", label: "Work email", type: "email", col: 2, autoComplete: "email" },
        { name: "password", label: "Password", type: "password", col: 2, help: "At least 8 characters with letters and numbers.", autoComplete: "new-password" },
        ...(inviteToken ? [] : [{ name: "orgName", label: "Company / workspace name", col: 2, help: "Creates your organization. You can also join one later by invitation.", placeholder: "Company / workspace name" }]),
      ]}
      action={registerAction}
      submitLabel="Create account"
      successMessage="Welcome to TaskFlow!"
      onSuccess={(d) => router.push(d.redirect)}
    />
  );
}

export function ForgotForm() {
  const [msg, setMsg] = useState(null);
  if (msg) {
    return (
      <div>
        <StatusPanel icon={MailCheck} tone="good" eyebrow="Account recovery" title="Check your" highlight="email.">{msg} The link works once and expires after an hour.</StatusPanel>
        <Link href="/login" className={`mt-5 ${authPrimaryBtn}`}>Back to sign in</Link>
        <p className="mt-3 text-center text-xs text-muted-foreground">Nothing arrived? Check your spam folder, or <button type="button" onClick={() => setMsg(null)} className="text-primary hover:underline">try another email</button>.</p>
      </div>
    );
  }
  return (
    <div>
      <StatusPanel icon={KeyRound} eyebrow="Account recovery" title="Forgot your" highlight="password?">Enter your account email and we&apos;ll send you a link to choose a new one.</StatusPanel>
      <div className="mt-5">
        <EntityForm variant="auth" schema={forgotSchema} defaultValues={{ email: "" }} fields={[{ name: "email", label: "Email", type: "email", col: 2, autoComplete: "email" }]} action={forgotPasswordAction} submitLabel="Send reset link" successMessage={null} onSuccess={(d) => setMsg(d.message)} />
      </div>
      <p className="mt-4 text-center text-sm"><Link className="text-primary hover:underline" href="/login">Back to sign in</Link></p>
    </div>
  );
}

export function ResetForm({ token }) {
  const router = useRouter();
  return (
    <EntityForm variant="auth" schema={resetSchema} defaultValues={{ token, password: "" }} fields={[{ name: "password", label: "New password", type: "password", col: 2, autoComplete: "new-password" }]} action={resetPasswordAction} submitLabel="Set new password" successMessage="Password updated. Please sign in." onSuccess={(d) => router.push(d.redirect)} />
  );
}
