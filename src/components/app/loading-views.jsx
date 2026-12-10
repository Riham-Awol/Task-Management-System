import { Skeleton } from "@/components/ui/misc";
import { BrandMark, BrandWordmark } from "@/components/ui/brand";

function Backdrop({ grid = true }) {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
      <div className="lp-pulse absolute -left-24 -top-24 size-80 rounded-full bg-primary/50 blur-[90px]" />
      <div className="lp-pulse absolute -right-20 top-10 size-72 rounded-full bg-[#2b4466]/70 blur-[90px] [animation-delay:-2s]" />
      {grid && (
        <div className="absolute inset-x-0 bottom-0 h-2/3 [perspective:500px]">
          <div className="lp-grid absolute inset-x-[-50%] bottom-[-20%] h-[170%] origin-bottom [transform:rotateX(62deg)]" />
        </div>
      )}
    </div>
  );
}

/** In-app page placeholder shaped like a dashboard page: dark hero with stat tiles, then cards. */
export function PageSkeleton({ stats = 4, label = "Loading" }) {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-[#0e1a2b] p-5 shadow-[0_30px_60px_-30px_rgba(14,26,43,0.7)] sm:p-8">
        <Backdrop />
        <div className="flex items-end justify-between gap-4">
          <div className="w-full max-w-lg space-y-3">
            <Skeleton dark className="h-3 w-28 rounded-full" />
            <Skeleton dark className="h-9 w-3/4" />
            <Skeleton dark className="h-4 w-full rounded-full" />
          </div>
          <Skeleton dark className="hidden h-9 w-32 shrink-0 rounded-full sm:block" />
        </div>
        {stats > 0 && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: stats }).map((_, i) => <Skeleton key={i} dark className={`h-32 rounded-3xl sm:h-36 ${i === 0 ? "!bg-primary/35" : ""}`} />)}
          </div>
        )}
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-3xl border border-white bg-white p-5 shadow-[0_2px_4px_rgba(23,43,69,0.04),0_20px_40px_-30px_rgba(23,43,69,0.35)]">
            <div className="flex items-center gap-3"><Skeleton className="size-9 rounded-xl" /><Skeleton className="h-4 w-40 rounded-full" /></div>
            <div className="mt-5 space-y-3">
              {Array.from({ length: 4 }).map((_, j) => <Skeleton key={j} className="h-10 rounded-xl" />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Full-screen branded loader for top-level pages (workspaces, account, admin, landing). */
export function FullScreenLoader({ label = "Loading" }) {
  return (
    <div className="relative isolate grid min-h-dvh place-items-center overflow-hidden bg-[#0e1a2b] px-5 text-white" role="status" aria-live="polite">
      <Backdrop />
      <div className="app-enter flex flex-col items-center">
        <div className="relative">
          <div className="lp-pulse absolute inset-0 -z-10 rounded-full bg-primary/40 blur-3xl" aria-hidden />
          <BrandMark tone="dark" className="lp-float h-20 sm:h-24" />
        </div>
        <BrandWordmark tone="dark" className="mt-5 h-5 sm:h-6" />
        <div className="mt-8 h-1 w-48 overflow-hidden rounded-full bg-white/10" aria-hidden>
          <div className="tf-indeterminate h-full w-2/5 rounded-full bg-linear-to-r from-primary via-[#e58aa4] to-[#a33a5e]" />
        </div>
        <p className="mt-4 text-sm text-white/55">{label}…</p>
      </div>
    </div>
  );
}
