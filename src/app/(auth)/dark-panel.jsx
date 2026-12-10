/** Compact dark panel in the landing style: navy, brand glow, grid floor. */
export function DarkPanel({ children }) {
  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-[#0e1a2b] p-5 text-white shadow-[0_24px_50px_-28px_rgba(14,26,43,0.8)]">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
        <div className="lp-pulse absolute -left-16 -top-20 size-56 rounded-full bg-primary/50 blur-[70px]" />
        <div className="lp-pulse absolute -right-16 top-6 size-48 rounded-full bg-[#2b4466]/70 blur-[70px] [animation-delay:-2s]" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 [perspective:400px]">
          <div className="lp-grid absolute inset-x-[-50%] bottom-[-20%] h-[170%] origin-bottom [transform:rotateX(62deg)]" />
        </div>
      </div>
      {children}
    </section>
  );
}
