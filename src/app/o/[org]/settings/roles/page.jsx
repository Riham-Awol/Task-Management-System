import { Plus } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { prisma } from "@/lib/db";
import { hasPerm } from "@/lib/context";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { Forbidden } from "@/components/app/forbidden";
import { RoleEditor, DeleteRole } from "../forms";
import { serialize } from "@/lib/utils";

export default async function RolesPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "role.manage")) return <Forbidden />;
  const roles = await prisma.role.findMany({ where: { orgId: ctx.orgId }, include: { _count: { select: { memberships: true } } }, orderBy: [{ isSystem: "desc" }, { name: "asc" }] });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><p className="text-sm text-muted-foreground">Default roles can have their permissions adjusted; Owner always keeps full access. Create custom roles for anything else. Super Admin is a platform role, separate from organizations.</p><RoleEditor orgSlug={ctx.org.slug} trigger={<Button size="sm"><Plus /> Custom role</Button>} /></div>
      <Card><CardContent className="p-0">
        <Table>
          <THead><TR><TH>Role</TH><TH>Type</TH><TH className="text-right">Permissions</TH><TH className="text-right">Members</TH><TH /></TR></THead>
          <TBody>{roles.map((r) => (
            <TR key={r.id}>
              <TD><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.description}</div></TD>
              <TD>{r.isClient ? <Badge tone="indigo">Client portal</Badge> : r.isSystem ? <Badge tone="slate">Default</Badge> : <Badge tone="purple">Custom</Badge>}</TD>
              <TD className="text-right tabular-nums">{r.permissions.length}</TD>
              <TD className="text-right tabular-nums">{r._count.memberships}</TD>
              <TD className="whitespace-nowrap text-right">{r.key !== "OWNER" && !r.isClient && <RoleEditor orgSlug={ctx.org.slug} role={serialize(r)} trigger={<Button size="sm" variant="ghost">Edit permissions</Button>} />}{!r.isSystem && <DeleteRole orgSlug={ctx.org.slug} id={r.id} />}</TD>
            </TR>
          ))}</TBody>
        </Table>
      </CardContent></Card>
    </div>
  );
}
