import Link from "next/link";
import { AuthIllustration } from "./illustration";

export default function AuthLayout({ children }) {
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-background px-4 py-8 sm:px-6">
      {/* Soft brand glows behind the card */}
      <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-primary/15 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-32 -left-24 size-96 rounded-full bg-navy/10 blur-3xl" aria-hidden />

      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[2rem] bg-white p-3 shadow-[0_24px_60px_-24px_rgba(23,43,69,0.25)] lg:grid-cols-[1fr_1.05fr]">
        <aside className="relative hidden flex-col overflow-hidden rounded-[1.6rem] bg-linear-to-br from-primary via-[color-mix(in_oklab,var(--color-primary)_85%,var(--color-navy))] to-navy p-10 text-white lg:flex">
          <span className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-white/10" aria-hidden />
          <span className="pointer-events-none absolute -bottom-20 -left-10 size-48 rounded-full bg-white/5" aria-hidden />
          <h2 className="relative text-3xl font-bold leading-tight tracking-tight">Simplify project delivery with one workspace</h2>
          <p className="relative mt-3 max-w-sm text-sm leading-relaxed text-white/75">Plan projects, track tasks and milestones, log time and keep client finances in one place.</p>
          <div className="relative mt-auto pt-8"><AuthIllustration /></div>
        </aside>

        <main className="flex flex-col justify-center px-5 py-10 sm:px-12 lg:px-14">
          <div className="mx-auto w-full max-w-sm">
            <Link href="/" className="mb-6 flex items-center justify-center gap-2 text-lg font-bold text-navy">
              <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-primary to-navy text-white">T</span>
              <span>Task<span className="text-primary">Flow</span></span>
            </Link>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
