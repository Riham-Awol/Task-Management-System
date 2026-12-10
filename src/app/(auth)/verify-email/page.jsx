import Link from "next/link";
import { Alert } from "@/components/ui/misc";
import { verifyEmail } from "@/server/auth";
import { getCurrentUser } from "@/lib/auth/session";
import { ResendVerification } from "./resend";

export const metadata = { title: "Verify email" };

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
  return (
    <div>
      <h1 className="text-center text-2xl font-bold tracking-tight text-navy sm:text-[1.75rem]">Email verification</h1>
      <div className="mt-6 space-y-4">
        {result === "ok" && <Alert tone="green" title="Email verified">Thanks! Your email address is confirmed.</Alert>}
        {result && result !== "ok" && <Alert tone="red">{result}</Alert>}
        {!token && user && !user.emailVerifiedAt && <Alert tone="blue">We sent a verification link to <b>{user.email}</b>.</Alert>}
        {user && !user.emailVerifiedAt && result !== "ok" && <ResendVerification />}
        <Link className="inline-block text-sm text-primary hover:underline" href={user ? "/orgs" : "/login"}>Continue</Link>
      </div>
    </div>
  );
}
