"use client";
import { ActionButton } from "@/components/app/confirm";
import { resendVerificationAction } from "@/server/actions/auth";

export function ResendVerification() {
  return <ActionButton variant="outline" action={resendVerificationAction} success="Verification email sent">Resend verification email</ActionButton>;
}
