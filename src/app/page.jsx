import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { Button } from "@/components/ui/button";
import { CheckCircle2, BarChart3, Wallet, ShieldCheck, Users, Kanban } from "lucide-react";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/orgs");
  const features = [
    { icon: Kanban, t: "Projects & tasks", d: "Kanban, list, calendar, timeline and Gantt views with dependencies, checklists and recurring work." },
    { icon: Wallet, t: "Financial control", d: "Invoices, payment schedules, expenses with approvals, budgets and real profitability per project." },
    { icon: BarChart3, t: "Executive insight", d: "Calculated project health with reasons, attention center and management reports in PDF, Excel and CSV." },
    { icon: Users, t: "Accountability", d: "Assignment history, completion evidence, delay explanations and objective performance metrics." },
    { icon: ShieldCheck, t: "Secure multi-tenancy", d: "Strict organization isolation, granular roles and an immutable, hash-chained audit trail." },
    { icon: CheckCircle2, t: "Client portal", d: "Clients review progress, approve milestones and deliverables, and see their invoices — nothing internal." },
  ];
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2 font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-primary text-white">T</span> TaskFlow</div>
        <div className="flex gap-2">
          <Button variant="ghost" asChild><Link href="/login">Sign in</Link></Button>
          <Button asChild><Link href="/register">Get started</Link></Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 pb-20 pt-12">
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">Run every software project — work, money and accountability — in one place.</h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-600">TaskFlow is a multi-tenant workspace for software companies, agencies and teams to plan, deliver and get paid.</p>
        <div className="mt-8 flex gap-3">
          <Button size="lg" asChild><Link href="/register">Create your workspace</Link></Button>
          <Button size="lg" variant="outline" asChild><Link href="/login">Sign in</Link></Button>
        </div>
        <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.t} className="rounded-xl border p-5">
              <f.icon className="size-5 text-primary" />
              <h3 className="mt-3 font-semibold">{f.t}</h3>
              <p className="mt-1 text-sm text-slate-600">{f.d}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
