"use client";
import { ConfirmAction } from "@/components/app/confirm";
import { Button } from "@/components/ui/button";
import { setOrgSuspendedAction, setUserDisabledAction, setSuperAdminAction } from "@/server/actions/admin";

export function AdminToggle({ kind, id, value, label }) {
  const action = kind === "org" ? setOrgSuspendedAction : kind === "user" ? setUserDisabledAction : setSuperAdminAction;
  // org/user toggles: value=true means currently active → action sets suspended/disabled=true
  const next = kind === "super" ? !value : value;
  return (
    <ConfirmAction
      trigger={<Button size="sm" variant="outline">{label}</Button>}
      title={`${label}?`}
      description="This change takes effect immediately."
      destructive={kind !== "super" && value}
      action={action}
      buildInput={() => ({ id, value: next })}
      success="Updated"
    />
  );
}
