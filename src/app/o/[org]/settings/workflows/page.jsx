import { Workflow } from "lucide-react";
import { pageCtx } from "@/lib/page";
import { hasPerm } from "@/lib/context";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { CardIcon } from "@/components/ui/misc";
import { Forbidden } from "@/components/app/forbidden";
import { WorkflowForm } from "../forms";
import { serialize } from "@/lib/utils";

export default async function WorkflowsPage({ params }) {
  const ctx = await pageCtx(params);
  if (!hasPerm(ctx, "settings.manage")) return <Forbidden />;
  return (
    <Card className="max-w-3xl">
      <CardHeader><CardTitle className="flex items-center gap-3"><CardIcon icon={Workflow} />Approval workflows, alerts and health rules</CardTitle><CardDescription>These settings drive budget alerts, deadline reminders, project health calculation, task review and expense approval for the whole organization.</CardDescription></CardHeader>
      <CardContent><WorkflowForm orgSlug={ctx.org.slug} settings={serialize(ctx.settings)} /></CardContent>
    </Card>
  );
}
