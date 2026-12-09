import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { loadOrgContext } from "@/lib/context";
import { getObject } from "@/lib/storage";

/** A delivered scheduled report. Only its recipient, while still a member, may download it. */
export async function GET(_req, { params }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const run = await prisma.reportRun.findUnique({ where: { id } });
  if (!run || run.recipientId !== session.userId || run.status !== "DELIVERED") return new Response("Not found", { status: 404 });
  const ctx = await loadOrgContext(session.userId, run.orgId, { byId: true });
  if (!ctx) return new Response("Not found", { status: 404 });
  const buf = await getObject(run.fileKey);
  if (!buf) return new Response("File missing from storage", { status: 410 });
  return new Response(buf, { headers: { "Content-Type": run.mimeType, "Content-Length": String(buf.length), "Content-Disposition": `attachment; filename="${run.fileName}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" } });
}
