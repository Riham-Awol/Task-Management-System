"use client";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/app/confirm";
import { acceptInviteAction } from "@/server/actions/auth";

export function AcceptInvite({ token }) {
  const router = useRouter();
  return <ActionButton action={acceptInviteAction} input={token} success="Invitation accepted" onSuccess={(d) => router.push(d.redirect)}>Accept invitation</ActionButton>;
}
