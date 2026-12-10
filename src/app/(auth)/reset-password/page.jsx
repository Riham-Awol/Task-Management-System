import Link from "next/link";
import { ResetForm } from "../auth-forms";
import { Alert } from "@/components/ui/misc";

export const metadata = { title: "Set new password" };

export default async function ResetPage({ searchParams }) {
  const { token } = await searchParams;
  return (
    <div>
      <h1 className="text-center text-2xl font-bold tracking-tight text-navy sm:text-[1.75rem]">Choose a new password</h1>
      {token ? <div className="mt-6"><ResetForm token={token} /></div> : <Alert tone="red" className="mt-6">This reset link is missing its token. <Link href="/forgot-password" className="underline">Request a new link</Link>.</Alert>}
    </div>
  );
}
