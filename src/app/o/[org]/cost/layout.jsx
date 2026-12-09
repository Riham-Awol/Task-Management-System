import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { PageHeader } from "@/components/ui/misc";
import { TabNav } from "@/components/app/filters";
import { Forbidden } from "@/components/app/forbidden";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/lib/db";

export const metadata = { title: "Cost intelligence" };

export default async function CostLayout({ children, params }) {
  const ctx = await pageCtx(params);
  if (ctx.isClient || !(hasPerm(ctx, "cost.view") || hasPerm(ctx, "cost.view_all"))) return <Forbidden />;
  const b = `/o/${ctx.org.slug}/cost`;
  const all = hasPerm(ctx, "cost.view_all");
  const manage = hasPerm(ctx, "cost.manage");
  const tabs = [
    { href: b, label: "Overview" },
    { href: `${b}/spend`, label: "Spend" },
    { href: `${b}/leakage`, label: "Leakage" },
    { href: `${b}/opportunities`, label: "Savings", prefix: true },
    { href: `${b}/verification`, label: "Verification" },
    { href: `${b}/saas`, label: "SaaS & licenses", prefix: true },
    { href: `${b}/procurement`, label: "Purchase orders", prefix: true },
    { href: `${b}/invoices`, label: "Supplier invoices", prefix: true },
    all && { href: `${b}/suppliers`, label: "Suppliers", prefix: true },
    { href: `${b}/budgets`, label: "Budgets" },
    manage && all && { href: `${b}/workforce`, label: "Workforce & branches" },
    manage && all && { href: `${b}/imports`, label: "Imports", prefix: true },
    { href: `${b}/assistant`, label: "Assistant" },
    hasPerm(ctx, "automation.manage") && { href: `${b}/automation`, label: "Automation" },
  ].filter(Boolean);
  const deptName = !all && ctx.membership.departmentId ? (await prisma.department.findUnique({ where: { id: ctx.membership.departmentId }, select: { name: true } }))?.name : null;
  return (
    <div>
      <PageHeader title="Cost intelligence" description={`Spend, leakage and savings across departments. Figures are in ${ctx.org.baseCurrency}; original amounts and currencies are always kept.`}>
        <div className="mt-2 flex flex-wrap gap-2">
          {ctx.org.isDemo && <Badge tone="amber">Demo organization — sample data</Badge>}
          {!all && <Badge tone="blue">Showing {deptName ? `the ${deptName} department` : "your department"} only</Badge>}
        </div>
      </PageHeader>
      <TabNav tabs={tabs} />
      {children}
    </div>
  );
}
