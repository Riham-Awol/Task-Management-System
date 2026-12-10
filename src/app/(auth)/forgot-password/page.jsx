import Link from "next/link";
import { ForgotForm } from "../auth-forms";

export const metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <div>
      <h1 className="text-center text-3xl font-bold tracking-tight text-navy">Reset your password</h1>
      <p className="mt-2 text-center text-sm text-muted-foreground">We&apos;ll email you a link to set a new password.</p>
      <div className="mt-8"><ForgotForm /></div>
      <p className="mt-6 text-center text-sm"><Link className="text-primary hover:underline" href="/login">Back to sign in</Link></p>
    </div>
  );
}
