"use client";
import { ActionButton } from "@/components/app/confirm";
import { resendVerificationAction } from "@/server/actions/auth";

export function ResendVerification() {
  return <ActionButton action={resendVerificationAction} success="Verification email sent" className="h-11 w-full rounded-full">Resend verification email</ActionButton>;
}
