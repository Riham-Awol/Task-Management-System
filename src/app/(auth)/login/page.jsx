import Link from "next/link";
import { LoginForm } from "../auth-forms";
import { Alert } from "@/components/ui/misc";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-1 text-sm text-muted-foreground">Welcome back. Sign in to your workspace.</p>
      {sp.reset && <Alert tone="green" className="mt-4">Your password was reset. Sign in with your new password.</Alert>}
      <div className="mt-6"><LoginForm next={sp.next} /></div>
      <div className="mt-6 flex justify-between text-sm">
        <Link className="text-primary hover:underline" href="/forgot-password">Forgot password?</Link>
        <Link className="text-primary hover:underline" href="/register">Create an account</Link>
      </div>
    </div>
  );
}
