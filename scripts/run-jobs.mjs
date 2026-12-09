// Run TaskFlow's background jobs once and exit. Schedule it with cron, e.g. every 15 minutes:
//   */15 * * * *  cd /srv/taskflow && npm run jobs
import "./register-alias.mjs";

const { runJobs } = await import("@/server/jobs");
const { prisma } = await import("@/lib/db");
try {
  const result = await runJobs();
  console.log(new Date().toISOString(), JSON.stringify(result));
} catch (e) {
  console.error("Jobs failed:", e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
