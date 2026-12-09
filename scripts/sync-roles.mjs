// Add new default roles/permissions (e.g. CostIQ) to organizations created before they existed.
//   npm run roles:sync
import "./register-alias.mjs";

const { prisma } = await import("@/lib/db");
const { syncSystemRoles } = await import("@/server/roles-sync");
try {
  for (const org of await prisma.organization.findMany({ select: { id: true, name: true } })) {
    const changes = await syncSystemRoles(prisma, org.id);
    console.log(`${org.name}: ${changes.length ? changes.join(", ") : "up to date"}`);
  }
} catch (e) {
  console.error("Role sync failed:", e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
