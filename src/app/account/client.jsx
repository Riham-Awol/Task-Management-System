"use client";
import { EntityForm } from "@/components/forms/entity-form";
import { ActionButton } from "@/components/app/confirm";
import { updateProfileAction, changePasswordAction, revokeSessionAction } from "@/server/actions/auth";
import { profileSchema, changePasswordSchema } from "@/lib/validation";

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
