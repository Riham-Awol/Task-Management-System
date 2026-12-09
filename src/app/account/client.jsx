"use client";
import { EntityForm } from "@/components/forms/entity-form";
import { ActionButton } from "@/components/app/confirm";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import { useAction } from "@/components/app/use-action";
import { updateProfileAction, changePasswordAction, revokeSessionAction, startMfaAction, confirmMfaAction, disableMfaAction, regenerateRecoveryCodesAction } from "@/server/actions/auth";
import { profileSchema, changePasswordSchema, mfaCodeSchema, mfaDisableSchema } from "@/lib/validation";

export function ProfileForm({ user }) {
  return (
    <EntityForm
      schema={profileSchema}
      defaultValues={user}
      fields={[{ name: "name", label: "Full name" }, { name: "title", label: "Job title" }, { name: "phone", label: "Phone" }, { name: "timezone", label: "Time zone", placeholder: "Africa/Addis_Ababa" }]}
      action={updateProfileAction}
      successMessage="Profile updated"
    />
  );
}

export function PasswordForm() {
  return (
    <EntityForm
      schema={changePasswordSchema}
      defaultValues={{ currentPassword: "", newPassword: "" }}
      fields={[{ name: "currentPassword", label: "Current password", type: "password", autoComplete: "current-password" }, { name: "newPassword", label: "New password", type: "password", autoComplete: "new-password" }]}
      action={changePasswordAction}
      submitLabel="Update password"
      successMessage="Password changed"
      onSuccess={(_, form) => form.reset()}
    />
  );
}

export function RevokeSession({ id }) {
  return <ActionButton size="sm" variant="outline" action={revokeSessionAction} input={id} success="Session revoked">Sign out</ActionButton>;
}

export function MfaCard({ enabled, recoveryLeft }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);

  if (codes) {
    return (
      <div className="space-y-3">
        <Alert tone="amber" title="Save your recovery codes now">Each code works once if you lose your device. They will not be shown again.</Alert>
        <pre id="mfa-recovery-codes" className="grid grid-cols-2 gap-1 rounded-md border bg-muted p-3 font-mono text-sm">{codes.join("\n")}</pre>
        <Button size="sm" onClick={() => { setCodes(null); router.refresh(); }}>I have saved them</Button>
      </div>
    );
  }

  if (enabled) {
    return (
      <div className="space-y-4">
        <p className="text-sm">Two-factor authentication is <Badge tone="green">On</Badge>. {recoveryLeft} recovery code{recoveryLeft === 1 ? "" : "s"} left.</p>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-sm font-medium">New recovery codes</p>
            <EntityForm schema={mfaCodeSchema} defaultValues={{ code: "" }} fields={[{ name: "code", label: "Current code", col: 2, autoComplete: "one-time-code" }]} action={regenerateRecoveryCodesAction} submitLabel="Generate" successMessage={null} onSuccess={(d) => setCodes(d.recoveryCodes)} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Turn off</p>
            <EntityForm schema={mfaDisableSchema} defaultValues={{ password: "", code: "" }} fields={[{ name: "password", label: "Password", type: "password", col: 2, autoComplete: "current-password" }, { name: "code", label: "Code", col: 2, autoComplete: "one-time-code" }]} action={disableMfaAction} submitLabel="Turn off" successMessage="Two-factor authentication turned off" onSuccess={() => router.refresh()} />
          </div>
        </div>
      </div>
    );
  }

  if (setup) {
    return (
      <div className="space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Scan the QR code with an authenticator app (for example Google Authenticator, Microsoft Authenticator, 1Password or Aegis).</li>
          <li>Or enter this key manually: <code id="mfa-secret" className="rounded bg-muted px-1 font-mono">{setup.secret}</code></li>
          <li>Enter the 6-digit code the app shows.</li>
        </ol>
        <div className="w-[180px] rounded-md border bg-white p-2" dangerouslySetInnerHTML={{ __html: setup.qrSvg }} />
        <EntityForm schema={mfaCodeSchema} defaultValues={{ code: "" }} fields={[{ name: "code", label: "Code from the app", autoComplete: "one-time-code" }]} action={confirmMfaAction} submitLabel="Turn on" successMessage="Two-factor authentication is on" onSuccess={(d) => setCodes(d.recoveryCodes)} />
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">Protect your account with a code from an authenticator app in addition to your password.</p>
      <Button size="sm" disabled={pending} onClick={async () => { const r = await run(startMfaAction, null, null, { success: null }); if (r?.ok) setSetup(r.data); }}>Set up</Button>
    </div>
  );
}
