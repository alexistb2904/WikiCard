ALTER TABLE "CardInstance" ADD COLUMN "recycledAt" TIMESTAMP(3);

CREATE INDEX "CardInstance_ownerId_recycledAt_idx" ON "CardInstance"("ownerId", "recycledAt");
