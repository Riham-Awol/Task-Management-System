import { contextForToken, renderFeed } from "@/server/calendar-feed";

export const dynamic = "force-dynamic";

/** Public, token-authenticated iCalendar feed. Unknown or revoked tokens get a plain 404. */
export async function GET(_req, { params }) {
  const { token } = await params;
  const ctx = await contextForToken(String(token).replace(/\.ics$/i, ""));
  if (!ctx) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const body = await renderFeed(ctx);
    return new Response(body, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="taskflow.ics"',
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (e) {
    console.error("[calendar-feed]", e?.message);
    return new Response("Feed unavailable", { status: 500 });
  }
}
