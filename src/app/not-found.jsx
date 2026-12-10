import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { NightScreen, nightPrimaryBtn, nightGhostBtn } from "@/components/app/night-screen";

export const metadata = { title: "Page not found" };

export default async function NotFound() {
  const user = await getCurrentUser().catch(() => null);
  return (
    <NightScreen
      big={<p className="lp-gradient-text mt-8 text-[7rem] font-black leading-none tracking-tighter sm:text-[10rem]" aria-hidden>404</p>}
      eyebrow="Page not found"
      title="This page got"
      highlight="lost in the shuffle."
      description="The link may be broken, the page may have moved, or your account may not have access to it."
    >
      <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <Link href={user ? "/orgs" : "/login"} className={nightPrimaryBtn}>{user ? "Go to your workspaces" : "Sign in"} <ArrowRight className="size-4" /></Link>
        <Link href="/" className={nightGhostBtn}><ArrowLeft className="size-4" /> TaskFlow home</Link>
      </div>
    </NightScreen>
  );
}
