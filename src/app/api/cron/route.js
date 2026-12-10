import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { runJobs } from "@/server/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Trigger background jobs. Requires `Authorization: Bearer $CRON_SECRET`.
 * Vercel Cron sends a GET with that header when CRON_SECRET is set on the
 * project; POST is kept for external schedulers (cron, GitHub Actions, etc.).
 */
async function handle(req) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!secret || given.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runJobs());
}

export const GET = handle;
export const POST = handle;
