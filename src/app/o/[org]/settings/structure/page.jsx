import { ListChecks, SlidersHorizontal, Building2, Tags } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CardIcon } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { SimpleItem, StatusEditor, CustomFieldEditor } from "../forms";
import { serialize } from "@/lib/utils";

export default async function StructurePage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "settings.manage")) return <Forbidden />;
  const [departments, statuses, fields, categories] = await Promise.all([
    prisma.department.findMany({ where: { orgId: ctx.orgId }, include: { _count: { select: { memberships: true } } }, orderBy: { name: "asc" } }),
    prisma.taskStatus.findMany({ where: { orgId: ctx.orgId }, include: { _count: { select: { tasks: true } } }, orderBy: { order: "asc" } }),
    prisma.customFieldDefinition.findMany({ where: { orgId: ctx.orgId }, orderBy: [{ entity: "asc" }, { order: "asc" }] }),
    prisma.expenseCategory.findMany({ where: { orgId: ctx.orgId }, orderBy: { name: "asc" } }),
  ]);
  const slug = ctx.org.slug;
  const Row = ({ children, actions }) => <li className="flex items-center justify-between gap-2 py-1.5 text-sm"><span className="flex items-center gap-2">{children}</span>{actions}</li>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle className="flex items-center gap-3"><CardIcon icon={ListChecks} />Task statuses (workflow)</CardTitle><StatusEditor orgSlug={slug} /></CardHeader>
        <CardContent><ul className="divide-y">{statuses.map((s) => <Row key={s.id} actions={<StatusEditor orgSlug={slug} status={serialize(s)} />}><span className="size-3 rounded-full" style={{ background: s.color }} />{s.name}<Badge tone="slate">{s.category.toLowerCase().replace("_", " ")}</Badge>{s.isDefault && <Badge tone="indigo">Default</Badge>}<span className="text-xs text-muted-foreground">{s._count.tasks} tasks</span></Row>)}</ul></CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle className="flex items-center gap-3"><CardIcon icon={SlidersHorizontal} />Custom fields</CardTitle><CustomFieldEditor orgSlug={slug} /></CardHeader>
        <CardContent>{fields.length === 0 ? <p className="text-sm text-muted-foreground">No custom fields. Add fields to capture extra project or task information.</p> : <ul className="divide-y">{fields.map((f) => <Row key={f.id} actions={<CustomFieldEditor orgSlug={slug} field={serialize(f)} />}>{f.label}<Badge tone="slate">{f.entity.toLowerCase()}</Badge><Badge tone="blue">{f.type.toLowerCase()}</Badge>{f.required && <Badge tone="amber">required</Badge>}</Row>)}</ul>}</CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle className="flex items-center gap-3"><CardIcon icon={Building2} />Departments</CardTitle><SimpleItem orgSlug={slug} kind="department" /></CardHeader>
        <CardContent><ul className="divide-y">{departments.map((d) => <Row key={d.id} actions={<SimpleItem orgSlug={slug} kind="department" item={serialize(d)} />}>{d.name}<span className="text-xs text-muted-foreground">{d._count.memberships} members</span></Row>)}</ul>{departments.length === 0 && <p className="text-sm text-muted-foreground">No departments.</p>}</CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle className="flex items-center gap-3"><CardIcon icon={Tags} />Expense categories</CardTitle><SimpleItem orgSlug={slug} kind="category" /></CardHeader>
        <CardContent><ul className="divide-y">{categories.map((c) => <Row key={c.id} actions={<SimpleItem orgSlug={slug} kind="category" item={serialize(c)} />}><span className={c.archived ? "text-muted-foreground line-through" : ""}>{c.name}</span>{c.archived && <Badge tone="slate">archived</Badge>}</Row>)}</ul></CardContent>
      </Card>
    </div>
  );
}
