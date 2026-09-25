CREATE TYPE "ReportTargetType" AS ENUM ('CARD', 'PROFILE', 'MESSAGE');
CREATE TYPE "ReportReason" AS ENUM ('SPAM', 'OFFENSIVE', 'HATE', 'HARASSMENT', 'IMPERSONATION', 'SEXUAL', 'SCAM', 'MISLEADING', 'COPYRIGHT', 'OTHER');
CREATE TYPE "ReportStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED');

ALTER TABLE "User" ADD COLUMN "registrationIpHash" TEXT;

CREATE TABLE "ModerationReport" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "reporterId" UUID NOT NULL,
    "targetType" "ReportTargetType" NOT NULL,
    "targetId" VARCHAR(120) NOT NULL,
    "targetLabel" VARCHAR(255),
    "targetOwnerId" UUID,
    "reason" "ReportReason" NOT NULL,
    "details" VARCHAR(1200),
    "snapshot" JSONB NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'OPEN',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "assignedAdminId" UUID,
    "resolution" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ModerationReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "User_registrationIpHash_idx" ON "User"("registrationIpHash");
CREATE INDEX "ModerationReport_status_priority_createdAt_idx" ON "ModerationReport"("status", "priority" DESC, "createdAt");
CREATE INDEX "ModerationReport_targetType_targetId_status_idx" ON "ModerationReport"("targetType", "targetId", "status");
CREATE INDEX "ModerationReport_targetType_targetLabel_idx" ON "ModerationReport"("targetType", "targetLabel");
CREATE INDEX "ModerationReport_reporterId_createdAt_idx" ON "ModerationReport"("reporterId", "createdAt" DESC);
CREATE INDEX "ModerationReport_targetOwnerId_status_createdAt_idx" ON "ModerationReport"("targetOwnerId", "status", "createdAt" DESC);
CREATE INDEX "ModerationReport_assignedAdminId_status_updatedAt_idx" ON "ModerationReport"("assignedAdminId", "status", "updatedAt" DESC);

ALTER TABLE "ModerationReport"
ADD CONSTRAINT "ModerationReport_reporterId_fkey"
FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ModerationReport"
ADD CONSTRAINT "ModerationReport_targetOwnerId_fkey"
FOREIGN KEY ("targetOwnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ModerationReport"
ADD CONSTRAINT "ModerationReport_assignedAdminId_fkey"
FOREIGN KEY ("assignedAdminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
