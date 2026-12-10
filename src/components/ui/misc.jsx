import { ArrowUpRight } from "lucide-react";
import { cn, initials } from "@/lib/utils";

export function Skeleton({ className }) {
  return <div className={cn("animate-pulse rounded-md bg-slate-200/70", className)} />;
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
    <div className="flex h-full items-start justify-between gap-3 rounded-2xl border border-border/70 bg-white p-4 shadow-[0_1px_2px_rgba(23,43,69,0.04)] transition hover:shadow-md">
      <div className="min-w-0">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={cn("mt-1 truncate text-2xl font-semibold tracking-tight", toneCls)}>{value}</div>
        {hint && <div className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</div>}
      </div>
      {Icon && <div className="rounded-xl bg-primary/10 p-2 text-primary"><Icon className="size-4" /></div>}
    </div>
  );
  return href ? <a href={href} className="block">{inner}</a> : inner;
}

/**
 * Large gradient KPI tile. Every value comes from the caller's real data;
 * `shade` only picks one of four brand gradients.
 */
const HERO_SHADES = [
  "from-navy to-primary",
  "from-primary to-[color-mix(in_oklab,var(--color-primary)_70%,white)]",
  "from-[color-mix(in_oklab,var(--color-primary)_85%,var(--color-navy))] to-[color-mix(in_oklab,var(--color-primary)_55%,white)]",
  "from-navy-soft to-[color-mix(in_oklab,var(--color-navy)_55%,white)]",
];
export function HeroStat({ label, value, hint, href, shade = 0 }) {
  const inner = (
    <div className={cn("group relative flex h-full min-h-32 flex-col justify-between overflow-hidden rounded-3xl bg-linear-to-br p-4 sm:min-h-36 sm:p-5 text-white shadow-[0_8px_24px_-12px_rgba(23,43,69,0.45)] transition hover:-translate-y-0.5", HERO_SHADES[shade % HERO_SHADES.length])}>
      <span className="pointer-events-none absolute -right-8 -top-10 size-32 rounded-full bg-white/10" aria-hidden />
      <div className="relative flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-white/90">{label}</span>
        {href && <span className="grid size-8 place-items-center rounded-full bg-white text-navy transition group-hover:rotate-45" aria-hidden><ArrowUpRight className="size-4" /></span>}
      </div>
      <div className="relative">
        <div className="text-3xl font-semibold tabular-nums tracking-tight sm:text-5xl">{value}</div>
        {hint && <div className="mt-1 text-xs text-white/75">{hint}</div>}
      </div>
    </div>
  );
  return href ? <a href={href} className="block h-full">{inner}</a> : inner;
}

export function PageHeader({ title, description, actions, children }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
