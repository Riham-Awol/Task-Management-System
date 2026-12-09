import { hasPerm } from "@/lib/context";

/** Sidebar navigation filtered by the member's permissions. */
export function buildNav(ctx, counts = {}) {
  const base = `/o/${ctx.org.slug}`;
  const can = (p) => hasPerm(ctx, p);
  const groups = [
    {
      label: "Overview",
      items: [
        { href: `${base}/dashboard`, label: "Dashboard", icon: "LayoutDashboard" },
        can("executive.view") && { href: `${base}/executive`, label: "Executive", icon: "Gauge" },
        { href: `${base}/me`, label: "My work", icon: "UserCircle", badge: counts.myOpen },
      ],
    },
    {
      label: "Delivery",
      items: [
        { href: `${base}/projects`, label: "Projects", icon: "FolderKanban" },
        { href: `${base}/tasks`, label: "Tasks", icon: "ListChecks" },
        { href: `${base}/milestones`, label: "Milestones", icon: "Flag", badge: counts.approvals },
        { href: `${base}/time`, label: "Time tracking", icon: "Timer" },
        { href: `${base}/qa`, label: "QA & releases", icon: "Bug" },
      ],
    },
    {
      label: "Business",
      items: [
        (can("client.manage") || can("finance.view")) && { href: `${base}/clients`, label: "Clients", icon: "Building2" },
        (can("finance.view") || can("expense.submit")) && { href: `${base}/finance`, label: "Finance", icon: "Wallet", badge: counts.pendingExpenses },
        (can("report.view") || can("report.financial")) && { href: `${base}/reports`, label: "Reports", icon: "FileBarChart" },
      ],
    },
    {
      label: "Cost intelligence",
      items: [
        (can("cost.view") || can("cost.view_all")) && { href: `${base}/cost`, label: "Cost overview", icon: "PiggyBank" },
        (can("cost.view") || can("cost.view_all")) && { href: `${base}/cost/leakage`, label: "Leakage", icon: "SearchCheck", badge: counts.costFindings },
        (can("cost.view") || can("cost.view_all")) && { href: `${base}/cost/opportunities`, label: "Savings", icon: "BadgeDollarSign" },
      ],
    },
    {
      label: "Team",
      items: [
        { href: `${base}/team`, label: "Team & workload", icon: "Users" },
        { href: `${base}/performance`, label: "Performance", icon: "TrendingUp" },
        { href: `${base}/communication`, label: "Communication", icon: "MessagesSquare" },
        { href: `${base}/documents`, label: "Documents", icon: "FileText" },
      ],
    },
    {
      label: "Administration",
      items: [
        can("audit.view") && { href: `${base}/audit`, label: "Audit trail", icon: "ScrollText" },
        (can("project.delete") || can("client.manage")) && { href: `${base}/archive`, label: "Archive", icon: "Archive" },
        { href: `${base}/settings`, label: "Settings", icon: "Settings" },
      ],
    },
  ];
  return groups.map((g) => ({ ...g, items: g.items.filter(Boolean) })).filter((g) => g.items.length);
}
