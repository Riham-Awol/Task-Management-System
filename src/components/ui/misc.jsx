import { ArrowUpRight } from "lucide-react";
import { cn, initials } from "@/lib/utils";

export function Skeleton({ className, dark = false }) {
  return <div className={cn("tf-skel rounded-2xl", dark && "tf-skel-dark", className)} aria-hidden />;
}

export function Progress({ value = 0, className, tone }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const color = tone === "red" ? "bg-red-500" : tone === "amber" ? "bg-amber-500" : tone === "green" ? "bg-emerald-500" : "bg-primary";
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-slate-100", className)} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Avatar({ name, color = "#6366f1", size = 28, className }) {
  return (
    <span title={name} className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white", className)} style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}>
      {initials(name)}
    </span>
  );
}

export function AvatarStack({ users = [], max = 4, size = 24 }) {
  const shown = users.slice(0, max);
  return (
    <div className="flex -space-x-1.5">
      {shown.map((u) => <Avatar key={u.id} name={u.name} color={u.avatarColor} size={size} />)}
      {users.length > max && <span className="inline-flex items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700 ring-2 ring-white" style={{ width: size, height: size }}>+{users.length - max}</span>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed bg-white px-6 py-12 text-center", className)}>
      {Icon && <div className="mb-3 rounded-full bg-indigo-50 p-3 text-primary"><Icon className="size-6" /></div>}
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "amber", title, children, className }) {
  const tones = { amber: "border-amber-200 bg-amber-50 text-amber-900", red: "border-red-200 bg-red-50 text-red-900", blue: "border-sky-200 bg-sky-50 text-sky-900", green: "border-emerald-200 bg-emerald-50 text-emerald-900" };
  return (
    <div className={cn("rounded-lg border px-4 py-3 text-sm", tones[tone], className)} role="alert">
      {title && <div className="font-semibold">{title}</div>}
      {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone, icon: Icon, href }) {
  const toneCls = tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : tone === "green" ? "text-emerald-600" : "text-slate-900";
  const inner = (
    <div className="flex h-full items-start justify-between gap-3 rounded-3xl border border-white bg-white p-4 shadow-[0_2px_4px_rgba(23,43,69,0.04),0_20px_40px_-30px_rgba(23,43,69,0.35)] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_24px_48px_-28px_rgba(118,36,63,0.45)] sm:p-5">
      <div className="min-w-0">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={cn("mt-1 truncate text-2xl font-semibold tracking-tight", toneCls)}>{value}</div>
        {hint && <div className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</div>}
      </div>
      {Icon && <div className="relative shrink-0"><span className="absolute inset-0 translate-x-1 translate-y-1 rounded-xl bg-navy/15" aria-hidden /><span className="relative grid size-9 place-items-center rounded-xl bg-linear-to-br from-primary to-[#a33a5e] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"><Icon className="size-4" /></span></div>}
    </div>
  );
  return href ? <a href={href} className="block">{inner}</a> : inner;
}

/**
 * KPI tile for the dark dashboard hero. Values come from the caller's real
 * data; `highlight` gives the burgundy gradient, others are glass.
 */
export function HeroStat({ label, value, hint, href, highlight = false }) {
  const inner = (
    <div className={cn(
      "group relative flex h-full min-h-32 flex-col justify-between overflow-hidden rounded-3xl p-4 text-white transition duration-300 hover:-translate-y-1 sm:min-h-36 sm:p-5",
      highlight ? "bg-linear-to-br from-primary to-[#a33a5e] shadow-[0_18px_40px_-16px_rgba(166,46,88,0.85)]" : "border border-white/10 bg-white/[0.06] backdrop-blur-sm hover:bg-white/[0.1]",
    )}>
      <span className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full bg-white/10 transition-transform duration-500 group-hover:scale-125" aria-hidden />
      <div className="relative flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-white/80">{label}</span>
        {href && <span className="grid size-8 place-items-center rounded-full bg-white text-navy transition group-hover:rotate-45" aria-hidden><ArrowUpRight className="size-4" /></span>}
      </div>
      <div className="relative">
        <div className="text-3xl font-bold tabular-nums tracking-tight sm:text-5xl">{value}</div>
        {hint && <div className="mt-1 text-xs text-white/65">{hint}</div>}
      </div>
    </div>
  );
  return href ? <a href={href} className="block h-full">{inner}</a> : inner;
}

/** Dark hero banner in the landing-page style: navy, brand glows, moving grid. */
export function HeroBanner({ eyebrow, title, highlight, description, actions, children }) {
  return (
    <section className="relative isolate overflow-hidden rounded-[2rem] bg-[#0e1a2b] p-5 text-white shadow-[0_30px_60px_-30px_rgba(14,26,43,0.7)] sm:p-8">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
        <div className="lp-pulse absolute -left-24 -top-24 size-80 rounded-full bg-primary/50 blur-[90px]" />
        <div className="lp-pulse absolute -right-20 top-10 size-72 rounded-full bg-[#2b4466]/70 blur-[90px] [animation-delay:-2s]" />
        <div className="absolute inset-x-0 bottom-0 h-2/3 [perspective:500px]">
          <div className="lp-grid absolute inset-x-[-50%] bottom-[-20%] h-[170%] origin-bottom [transform:rotateX(62deg)]" />
        </div>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow && <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e58aa4]">{eyebrow}</div>}
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{title}{highlight && <> <span className="lp-gradient-text">{highlight}</span></>}</h1>
          {description && <p className="mt-2 max-w-2xl text-sm text-white/65 sm:text-base">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-6">{children}</div>}
    </section>
  );
}

/** Small raised gradient icon for card titles. */
export function CardIcon({ icon: Icon }) {
  return <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-linear-to-br from-primary to-[#a33a5e] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"><Icon className="size-4" /></span>;
}

export function PageHeader({ title, description, actions, children }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <span className="mb-2 block h-1 w-10 rounded-full bg-linear-to-r from-primary to-[#e58aa4]" aria-hidden />
        <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
