import Link from "next/link";
import { ForgotForm } from "../auth-forms";

export const metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <div>
      <h1 className="text-center text-2xl font-bold tracking-tight text-navy sm:text-[1.75rem]">Reset your password</h1>
      <p className="mt-1.5 text-center text-sm text-muted-foreground">We&apos;ll email you a link to set a new password.</p>
      <div className="mt-6"><ForgotForm /></div>
      <p className="mt-4 text-center text-sm"><Link className="text-primary hover:underline" href="/login">Back to sign in</Link></p>
    </div>
  );
}
