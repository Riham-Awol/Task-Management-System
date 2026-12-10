import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata = { title: "Page not found" };

/** A few loose "papers" drifting around the 404, echoing the landing hero. */
const PAPERS = [
  { cls: "left-[6%] top-[16%] w-36", r: "-12deg", d: "0s", bar: "w-3/4" },
  { cls: "right-[8%] top-[12%] w-40", r: "9deg", d: "-1.5s", bar: "w-2/3", accent: true },
  { cls: "left-[10%] bottom-[18%] w-32", r: "7deg", d: "-3s", bar: "w-1/2" },
  { cls: "right-[12%] bottom-[16%] w-36", r: "-8deg", d: "-4.5s", bar: "w-3/5" },
];

export default async function NotFound() {
  const user = await getCurrentUser().catch(() => null);
  return (
    <div className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-[#0e1a2b] px-5 py-16 text-white">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
        <div className="lp-pulse absolute -left-32 -top-32 size-[28rem] rounded-full bg-primary/45 blur-[110px]" />
        <div className="lp-pulse absolute -right-24 top-1/4 size-96 rounded-full bg-[#2b4466]/70 blur-[110px] [animation-delay:-2s]" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 [perspective:600px]">
          <div className="lp-grid absolute inset-x-[-50%] bottom-[-20%] h-[170%] origin-bottom [transform:rotateX(64deg)]" />
        </div>
        {PAPERS.map((p, i) => (
          <div key={i} className={`lp-float absolute hidden rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm md:block ${p.cls}`} style={{ "--r": p.r, animationDelay: p.d }}>
            <div className={`h-2 rounded-full ${p.accent ? "bg-linear-to-r from-primary to-[#a33a5e]" : "bg-white/25"} ${p.bar}`} />
            <div className="mt-2 h-1.5 w-full rounded-full bg-white/10" />
            <div className="mt-1.5 h-1.5 w-4/5 rounded-full bg-white/10" />
            <div className="mt-3 flex gap-1.5"><span className="size-3 rounded-full bg-white/15" /><span className="size-3 rounded-full bg-white/15" /></div>
          </div>
        ))}
      </div>

      <main className="app-enter mx-auto max-w-xl text-center">
        <Link href="/" className="inline-flex items-center gap-2 text-base font-bold">
          <span className="grid size-8 place-items-center rounded-xl bg-linear-to-br from-primary to-[#a33a5e] text-sm">T</span>
          <span>Task<span className="text-[#e58aa4]">Flow</span></span>
        </Link>
        <p className="lp-gradient-text mt-8 text-[7rem] font-black leading-none tracking-tighter sm:text-[10rem]" aria-hidden>404</p>
        <div className="mt-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#e58aa4]">Page not found</div>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">This page got <span className="lp-gradient-text">lost in the shuffle.</span></h1>
        <p className="mx-auto mt-3 max-w-md text-sm text-white/65 sm:text-base">The link may be broken, the page may have moved, or your account may not have access to it.</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href={user ? "/orgs" : "/login"} className="inline-flex h-11 items-center gap-2 rounded-full bg-linear-to-r from-primary to-[#a33a5e] px-6 text-sm font-medium text-white shadow-[0_18px_40px_-16px_rgba(166,46,88,0.85)] transition hover:brightness-110">
            {user ? "Go to your workspaces" : "Sign in"} <ArrowRight className="size-4" />
          </Link>
          <Link href="/" className="inline-flex h-11 items-center gap-2 rounded-full border border-white/20 bg-white/5 px-6 text-sm font-medium text-white backdrop-blur transition hover:bg-white/10">
            <ArrowLeft className="size-4" /> TaskFlow home
          </Link>
        </div>
      </main>
    </div>
  );
}
