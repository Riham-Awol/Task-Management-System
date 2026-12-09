import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { runJobs } from "@/server/jobs";

/** Trigger background jobs. Requires `Authorization: Bearer $CRON_SECRET`. */
export async function POST(req) {
  const secret = process.env.CRON_SECRET;
  const given = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!secret || given.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runJobs());
}
