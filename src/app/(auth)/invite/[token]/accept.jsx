"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { ActionButton } from "@/components/app/confirm";
import { Button } from "@/components/ui/button";
import { acceptInviteAction, logoutAction } from "@/server/actions/auth";

export function AcceptInvite({ token }) {
  const router = useRouter();
  return <ActionButton action={acceptInviteAction} input={token} success="Invitation accepted" onSuccess={(d) => router.push(d.redirect)} className="h-11 w-full rounded-full">Accept invitation</ActionButton>;
}

/** Sign out and come straight back to this invitation. */
export function SwitchAccount({ token }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" className="h-11 w-full rounded-full" disabled={pending} onClick={() => start(() => logoutAction(`/invite/${token}`))}>
      <LogOut className="size-4" /> {pending ? "Signing out…" : "Sign out and switch account"}
    </Button>
  );
}
