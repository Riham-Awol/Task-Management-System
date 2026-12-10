import Link from "next/link";
import { LoginForm } from "../auth-forms";
import { Alert } from "@/components/ui/misc";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }) {
  const sp = await searchParams;
  return (
    <div>
      <h1 className="text-center text-2xl font-bold tracking-tight text-navy sm:text-[1.75rem]">Welcome back</h1>
      <p className="mt-1.5 text-center text-sm text-muted-foreground">Please log in to your account</p>
      {sp.reset && <Alert tone="green" className="mt-4">Your password was reset. Sign in with your new password.</Alert>}
      <div className="mt-6"><LoginForm next={sp.next} /></div>
      <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />New to TaskFlow?<span className="h-px flex-1 bg-border" /></div>
      <Link href="/register" className="flex h-11 w-full items-center justify-center rounded-xl border border-border text-sm font-semibold text-navy transition hover:border-primary/40 hover:bg-primary/5">Create an account</Link>
    </div>
  );
}
