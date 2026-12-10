// Optional in-process scheduler: set JOBS_INTERVAL_MINUTES to run background
// jobs (overdue detection, reminders, budget alerts, recurring tasks) on a timer.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Serverless functions are not long-lived; Vercel Cron calls /api/cron instead.
  if (process.env.VERCEL) return;
  const minutes = Number(process.env.JOBS_INTERVAL_MINUTES || 0);
  if (!minutes) return;
  const { runJobs } = await import("./server/jobs");
  const tick = () => runJobs().then((r) => console.info("[jobs]", JSON.stringify(r))).catch((e) => console.error("[jobs] failed", e));
  setTimeout(tick, 15000);
  setInterval(tick, minutes * 60000);
}
