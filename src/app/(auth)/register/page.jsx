import Link from "next/link";
import { RegisterForm } from "../auth-forms";

export const metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <div>
      <h1 className="text-center text-2xl font-bold tracking-tight text-navy sm:text-[1.75rem]">Create your account</h1>
      <p className="mt-1.5 text-center text-sm text-muted-foreground">Start a workspace for your company in under a minute.</p>
      <div className="mt-6"><RegisterForm /></div>
      <p className="mt-4 text-center text-sm text-muted-foreground">Already have an account? <Link className="text-primary hover:underline" href="/login">Sign in</Link></p>
    </div>
  );
}
