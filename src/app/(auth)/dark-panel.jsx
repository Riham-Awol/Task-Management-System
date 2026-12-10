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

/** Dark panel with an icon, eyebrow and a two-tone heading, for auth status screens. */
export function StatusPanel({ icon: Icon, tone = "brand", eyebrow, title, highlight, children }) {
  const iconTone = tone === "good" ? "text-[#7be08c]" : tone === "bad" ? "text-[#ff9aa8]" : "text-[#e58aa4]";
  return (
    <DarkPanel>
      <span className="grid size-11 place-items-center rounded-2xl border border-white/10 bg-white/[0.08]"><Icon className={`size-5 ${iconTone}`} /></span>
      {eyebrow && <div className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-[#e58aa4]">{eyebrow}</div>}
      <h1 className="mt-1 text-2xl font-bold leading-tight tracking-tight">{title}{highlight && <> <span className="lp-gradient-text">{highlight}</span></>}</h1>
      {children && <div className="mt-2 text-sm text-white/65">{children}</div>}
    </DarkPanel>
  );
}

export const authPrimaryBtn = "inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-white shadow-[0_10px_24px_-10px_rgba(118,36,63,0.8)] transition hover:brightness-110";
export const authOutlineBtn = "inline-flex h-11 w-full items-center justify-center rounded-full border px-5 text-sm font-medium text-navy transition hover:bg-slate-50";
