import { pageCtx, loadProject } from "@/lib/page";
import { retroBoard } from "@/server/retros";
import { RetroBoard } from "@/components/projects/retro";
import { serialize } from "@/lib/utils";

export const metadata = { title: "Retrospective" };

export default async function ProjectRetroPage({ params }) {
  const { id } = await params;
  const ctx = await pageCtx(params);
  const p = await loadProject(ctx, id);
  const board = await retroBoard(ctx, p.id);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Add what went well, what to improve and ideas to try. Vote for the cards that matter most; project leads can turn improvements and ideas into tasks. Votes rank ideas, not people.</p>
      <RetroBoard board={serialize(board)} projectId={p.id} orgSlug={ctx.org.slug} />
    </div>
  );
}
