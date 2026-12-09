import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { routeContext } from "@/lib/route-auth";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const { ctx, error } = await routeContext(searchParams.get("org"), { allowClient: true });
  if (error) return error;
  const unread = await prisma.notification.count({ where: { userId: ctx.userId, orgId: ctx.orgId, readAt: null } });
  if (searchParams.get("countOnly")) return NextResponse.json({ unread });
  const items = await prisma.notification.findMany({ where: { userId: ctx.userId, orgId: ctx.orgId }, orderBy: { createdAt: "desc" }, take: 20 });
  return NextResponse.json({ unread, items });
}
