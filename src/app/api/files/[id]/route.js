import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { loadOrgContext } from "@/lib/context";
import { authorizeAttachment } from "@/server/files";
import { getObject } from "@/lib/storage";

/** Authorized file download. Never serves files without an org-scoped permission check. */
export async function GET(req, { params }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const att = await prisma.attachment.findUnique({ where: { id }, select: { orgId: true } });
  if (!att) return new Response("Not found", { status: 404 });
  const ctx = await loadOrgContext(session.userId, att.orgId, { byId: true });
  if (!ctx) return new Response("Not found", { status: 404 });
  try {
    const file = await authorizeAttachment(ctx, id);
    const buf = await getObject(file.storageKey);
    if (!buf) return new Response("File missing from storage", { status: 410 });
    const inline = new URL(req.url).searchParams.get("inline") === "1" && /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(file.mimeType);
    return new Response(buf, {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(buf.length),
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file.filename.replace(/"/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
