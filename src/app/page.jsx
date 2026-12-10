import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import {
  ArrowRight, CheckCircle2, BarChart3, Wallet, ShieldCheck, Users, KanbanSquare, Building2, Lock, KeyRound,
  FileLock2, Fingerprint, ListChecks, Timer, Flag,
} from "lucide-react";
import { Tilt, Reveal, StickyNav } from "@/components/landing/motion";
import { HeroPapers } from "@/components/landing/hero-papers";
import { ViewsCarousel } from "@/components/landing/views-carousel";

export const metadata = {
  title: { absolute: "TaskFlow · Projects, tasks and finance for software teams" },
  description: "Plan projects, track tasks and milestones, log time, invoice clients and see real profitability, in one secure multi-tenant workspace.",
};

const FEATURES = [
  { icon: KanbanSquare, t: "Projects & tasks", d: "Kanban, list, calendar, timeline and Gantt views with dependencies, checklists and recurring work." },
  { icon: Wallet, t: "Financial control", d: "Invoices, payment schedules, expenses with approvals, budgets and real profitability per project." },
  { icon: BarChart3, t: "Executive insight", d: "Calculated project health with reasons, an attention center and reports in PDF, Excel and CSV." },
  { icon: Users, t: "Accountability", d: "Assignment history, completion evidence and delay explanations. No rankings, no surveillance." },
  { icon: ShieldCheck, t: "Secure multi-tenancy", d: "Strict organization isolation, granular roles and a hash-chained, append-only audit trail." },
  { icon: Building2, t: "Client portal", d: "Clients follow progress, approve milestones and see their invoices, and nothing internal." },
];

const STEPS = [
  { n: "01", t: "Create your workspace", d: "Register, name your company and you are the owner. Set your currency, brand color and task statuses." },
  { n: "02", t: "Invite your team and clients", d: "Send invitation links with a role. Clients only ever see the portal for their own account." },
  { n: "03", t: "Plan, deliver, get paid", d: "Run projects through milestones, log time, raise invoices and watch health and profit update." },
];

const SECURITY = [
  { icon: Lock, t: "Server-side permissions", d: "Every action is checked on the server, never only in the browser." },
  { icon: Building2, t: "Tenant isolation", d: "Each query is scoped to your organization." },
  { icon: FileLock2, t: "Tamper-evident audit", d: "Append-only log where each entry is chained to the previous one." },
  { icon: Fingerprint, t: "Two-factor sign-in", d: "Authenticator-app codes with recovery codes; secrets encrypted at rest." },
  { icon: KeyRound, t: "Private files", d: "Uploads are validated and only served through permission-checked links." },
];

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/orgs");
  const year = new Date().getFullYear();

  return (
    <div id="top" className="min-h-screen overflow-x-hidden bg-white text-navy [scroll-behavior:smooth]">
      <StickyNav>
        <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8" aria-label="Main">
          <Logo light />
          <div className="hidden items-center gap-8 text-sm font-medium text-white/75 md:flex">
            <a href="#features" className="transition hover:text-white">Features</a>
            <a href="#views" className="transition hover:text-white">Views</a>
            <a href="#how" className="transition hover:text-white">How it works</a>
            <a href="#security" className="transition hover:text-white">Security</a>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/login" className="rounded-full px-4 py-2 text-sm font-semibold text-white/90 transition hover:bg-white/10 hover:text-white">Sign in</Link>
            <Link href="/register" className="lp-shine relative overflow-hidden rounded-full bg-white px-4 py-2 text-sm font-semibold text-primary shadow-lg shadow-black/20 transition hover:scale-[1.03]">Get started</Link>
          </div>
        </nav>
      </StickyNav>

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative isolate overflow-hidden bg-[#0e1a2b] pb-20 pt-24 text-white sm:pt-28 lg:pb-24">
        <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
          <div className="lp-pulse absolute -left-40 top-10 size-[34rem] rounded-full bg-primary/50 blur-[120px]" />
          <div className="lp-pulse absolute -right-32 top-40 size-[30rem] rounded-full bg-[#2b4466]/70 blur-[110px] [animation-delay:-2s]" />
          <div className="absolute inset-x-0 bottom-0 h-[55%] [perspective:600px]">
            <div className="lp-grid absolute inset-x-[-50%] bottom-[-10%] h-[160%] origin-bottom [transform:rotateX(62deg)]" />
          </div>
        </div>

        <div className="mx-auto grid max-w-7xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
          <div>
            <Reveal delay={80}>
              <h1 className="text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl lg:text-[4.1rem]">
                Run every project.<br />
                <span className="lp-gradient-text">Work, money and accountability</span><br />
                in one place.
              </h1>
            </Reveal>
            <Reveal delay={160}>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/70">TaskFlow is a multi-tenant workspace to plan projects, deliver tasks and milestones, track time and get paid, with every number calculated from your own data.</p>
            </Reveal>
            <Reveal delay={240}>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <Link href="/register" className="lp-shine group relative inline-flex h-13 items-center gap-2 overflow-hidden rounded-full bg-linear-to-r from-primary to-[#a33a5e] px-7 text-[15px] font-semibold text-white shadow-[0_12px_40px_-8px_rgba(166,46,88,0.7)] transition hover:scale-[1.03]">
                  Create your workspace <ArrowRight className="size-4 transition group-hover:translate-x-1" />
                </Link>
                <Link href="/login" className="inline-flex h-13 items-center rounded-full border border-white/20 bg-white/5 px-7 text-[15px] font-semibold text-white backdrop-blur transition hover:bg-white/10">Sign in</Link>
              </div>
            </Reveal>
            <Reveal delay={320}>
              <ul className="mt-9 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/60">
                {["Role-based access", "Client portal", "Audit trail", "PDF & Excel reports"].map((x) => (
                  <li key={x} className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-[#e58aa4]" />{x}</li>
                ))}
              </ul>
            </Reveal>
          </div>

          <Reveal delay={200}>
            <div className="pb-6 pt-4 lg:pt-0"><HeroPapers /></div>
          </Reveal>
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────────── */}
      <section id="features" className="relative scroll-mt-20 bg-background py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionHead eyebrow="Features" title="Everything a delivery team needs" text="One workspace from the first task to the final invoice, with permissions for every role." />
          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <Reveal key={f.t} delay={i * 70}>
                <Tilt max={12} className="h-full">
                  <div className="group relative h-full overflow-hidden rounded-3xl border border-white bg-white p-7 shadow-[0_2px_4px_rgba(23,43,69,0.04),0_24px_48px_-32px_rgba(23,43,69,0.35)] transition-shadow duration-300 hover:shadow-[0_30px_60px_-30px_rgba(118,36,63,0.45)]">
                    <div className="pointer-events-none absolute -right-16 -top-16 size-40 rounded-full bg-primary/5 transition-all duration-500 group-hover:scale-150 group-hover:bg-primary/10" aria-hidden />
                    <IconCube icon={f.icon} />
                    <h3 className="relative mt-6 text-lg font-semibold [transform:translateZ(30px)]">{f.t}</h3>
                    <p className="relative mt-2 text-[15px] leading-relaxed text-muted-foreground [transform:translateZ(20px)]">{f.d}</p>
                  </div>
                </Tilt>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── Views carousel ───────────────────────────────────── */}
      <section id="views" className="relative scroll-mt-20 overflow-hidden bg-white py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionHead eyebrow="Views" title="See the same work six ways" text="Switch between board, list, calendar, timeline, Gantt and team workload without losing your filters." />
          <ViewsCarousel />
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────── */}
      <section id="how" className="relative scroll-mt-20 bg-background py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SectionHead eyebrow="How it works" title="Up and running in three steps" />
          <div className="relative mt-16 grid gap-6 md:grid-cols-3">
            <div className="absolute left-[16%] right-[16%] top-10 hidden h-px bg-linear-to-r from-transparent via-primary/40 to-transparent md:block" aria-hidden />
            {STEPS.map((s, i) => (
              <Reveal key={s.n} delay={i * 120} className="relative text-center">
                <div className="relative mx-auto grid size-20 place-items-center [perspective:600px]">
                  <div className="lp-float grid size-20 place-items-center rounded-3xl bg-linear-to-br from-primary to-navy text-2xl font-bold text-white shadow-[0_20px_40px_-15px_rgba(118,36,63,0.7)]" style={{ "--r": `${(i - 1) * 6}deg`, animationDelay: `${i * -1.5}s` }}>{s.n}</div>
                </div>
                <h3 className="mt-6 text-xl font-semibold">{s.t}</h3>
                <p className="mx-auto mt-2 max-w-xs text-[15px] leading-relaxed text-muted-foreground">{s.d}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── Security ─────────────────────────────────────────── */}
      <section id="security" className="relative scroll-mt-20 overflow-hidden bg-white py-24 sm:py-32">
        <div className="mx-auto grid max-w-7xl items-center gap-16 px-5 sm:px-8 lg:grid-cols-2">
          <div>
            <SectionHead align="left" eyebrow="Security" title="Built so the numbers can be trusted" text="TaskFlow never reports estimates as actuals, never ranks people, and keeps every organization's data separate." />
            <ul className="mt-10 space-y-4">
              {SECURITY.map((s, i) => (
                <Reveal as="li" key={s.t} delay={i * 70} className="flex gap-4 rounded-2xl border border-transparent p-3 transition hover:border-border hover:bg-background">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><s.icon className="size-5" /></span>
                  <span><span className="block font-semibold">{s.t}</span><span className="text-[15px] text-muted-foreground">{s.d}</span></span>
                </Reveal>
              ))}
            </ul>
          </div>
          <Reveal delay={150}><ShieldScene /></Reveal>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────── */}
      <section className="px-5 pb-24 sm:px-8">
        <Reveal>
          <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] bg-linear-to-br from-primary via-[#5a1f3c] to-navy px-8 py-16 text-center text-white sm:px-16 sm:py-20">
            <div className="pointer-events-none absolute inset-0 [perspective:900px]" aria-hidden>
              <div className="lp-ring absolute -right-24 -top-24 size-80 rounded-full border-[14px] border-white/10" />
              <div className="lp-ring-b absolute -bottom-28 -left-20 size-72 rounded-full border-[10px] border-white/10" />
            </div>
            <h2 className="relative mx-auto max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">Bring your next project into TaskFlow</h2>
            <p className="relative mx-auto mt-4 max-w-xl text-white/75">Create a workspace, invite your team and have your first project on the board in minutes.</p>
            <div className="relative mt-9 flex flex-wrap justify-center gap-3">
              <Link href="/register" className="lp-shine group relative inline-flex h-13 items-center gap-2 overflow-hidden rounded-full bg-white px-7 text-[15px] font-semibold text-primary shadow-xl transition hover:scale-[1.03]">Get started <ArrowRight className="size-4 transition group-hover:translate-x-1" /></Link>
              <Link href="/login" className="inline-flex h-13 items-center rounded-full border border-white/30 px-7 text-[15px] font-semibold text-white transition hover:bg-white/10">I already have an account</Link>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className="relative overflow-hidden bg-[#0e1a2b] text-white">
        <div className="pointer-events-none absolute -top-40 left-1/2 size-[30rem] -translate-x-1/2 rounded-full bg-primary/25 blur-[120px]" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo light />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/60">Projects, tasks, milestones, time and finance for software teams, in one secure workspace.</p>
          </div>
          <FooterCol title="Product" links={[["#features", "Features"], ["#views", "Views"], ["#how", "How it works"], ["#security", "Security"]]} />
          <FooterCol title="Account" links={[["/register", "Create workspace"], ["/login", "Sign in"], ["/forgot-password", "Reset password"]]} />
          <div>
            <h4 className="text-sm font-semibold">What you get</h4>
            <ul className="mt-4 space-y-2.5 text-sm text-white/60">
              <li className="flex items-center gap-2"><ListChecks className="size-4 text-[#e58aa4]" /> Tasks & milestones</li>
              <li className="flex items-center gap-2"><Timer className="size-4 text-[#e58aa4]" /> Time tracking</li>
              <li className="flex items-center gap-2"><Wallet className="size-4 text-[#e58aa4]" /> Invoices & expenses</li>
              <li className="flex items-center gap-2"><Flag className="size-4 text-[#e58aa4]" /> Client approvals</li>
            </ul>
          </div>
        </div>
        <div className="relative border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-white/45 sm:flex-row sm:px-8">
            <span>© {year} TaskFlow. All rights reserved.</span>
            <a href="#top" className="transition hover:text-white">Back to top ↑</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

/* ─── Pieces ─────────────────────────────────────────────────── */

function Logo({ light }) {
  return (
    <Link href="/" className={`flex items-center gap-2.5 text-lg font-bold ${light ? "text-white" : "text-navy"}`}>
      <span className="grid size-9 place-items-center rounded-xl bg-linear-to-br from-primary to-[#a33a5e] text-white shadow-lg shadow-primary/40">T</span>
      <span>Task<span className={light ? "text-[#f4b6c6]" : "text-primary"}>Flow</span></span>
    </Link>
  );
}

function SectionHead({ eyebrow, title, text, align = "center" }) {
  return (
    <Reveal className={align === "center" ? "mx-auto max-w-2xl text-center" : "max-w-xl"}>
      <span className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">{eyebrow}</span>
      <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-5xl">{title}</h2>
      {text && <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{text}</p>}
    </Reveal>
  );
}

function FooterCol({ title, links }) {
  return (
    <div>
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-4 space-y-2.5 text-sm text-white/60">
        {links.map(([href, label]) => (
          <li key={href}>{href.startsWith("#") ? <a href={href} className="transition hover:text-white">{label}</a> : <Link href={href} className="transition hover:text-white">{label}</Link>}</li>
        ))}
      </ul>
    </div>
  );
}

/** Icon on a small 3D block that lifts off the card. */
function IconCube({ icon: Icon }) {
  return (
    <div className="relative size-14 [transform-style:preserve-3d] [transform:translateZ(40px)]">
      <div className="absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-2xl bg-navy/15" aria-hidden />
      <div className="relative grid size-14 place-items-center rounded-2xl bg-linear-to-br from-primary to-[#a33a5e] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-transform duration-500 group-hover:-translate-y-1 group-hover:rotate-[-6deg]">
        <Icon className="size-6" />
      </div>
    </div>
  );
}

/** Decorative 3D shield with orbiting rings for the security section. */
function ShieldScene() {
  return (
    <div className="relative mx-auto grid aspect-square w-full max-w-md place-items-center [perspective:900px]" aria-hidden>
      <div className="absolute inset-10 rounded-full bg-primary/15 blur-3xl" />
      <div className="lp-ring absolute size-[88%] rounded-full border-2 border-dashed border-primary/30" />
      <div className="lp-ring-b absolute size-[72%] rounded-full border-[6px] border-navy/10" />
      <div className="lp-ring absolute size-[56%] rounded-full border-2 border-primary/20 [animation-duration:9s] [animation-direction:reverse]" />
      <div className="lp-float relative grid size-44 place-items-center rounded-[2.5rem] bg-linear-to-br from-primary via-[#8f2f52] to-navy text-white shadow-[0_40px_80px_-25px_rgba(118,36,63,0.75)]" style={{ "--r": "-8deg" }}>
        <div className="absolute inset-0 rounded-[2.5rem] bg-linear-to-b from-white/25 to-transparent" />
        <ShieldCheck className="relative size-20" strokeWidth={1.5} />
      </div>
      {[Lock, Fingerprint, KeyRound, FileLock2].map((I, i) => (
        <span key={i} className="lp-float absolute grid size-12 place-items-center rounded-2xl bg-white text-primary shadow-xl" style={{ top: ["8%", "20%", "72%", "78%"][i], left: ["20%", "82%", "86%", "10%"][i], animationDelay: `${i * -1.3}s`, "--r": `${(i % 2 ? 1 : -1) * 8}deg` }}>
          <I className="size-5" />
        </span>
      ))}
    </div>
  );
}
