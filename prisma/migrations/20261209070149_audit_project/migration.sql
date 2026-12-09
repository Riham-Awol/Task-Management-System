-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "projectId" TEXT;

-- CreateIndex
CREATE INDEX "AuditLog_orgId_projectId_createdAt_idx" ON "AuditLog"("orgId", "projectId", "createdAt");
