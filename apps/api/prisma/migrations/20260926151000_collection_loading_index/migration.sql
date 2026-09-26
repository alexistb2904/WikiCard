CREATE INDEX CONCURRENTLY IF NOT EXISTS "CardInstance_ownerId_recycledAt_cardDefinitionId_idx" ON "CardInstance"("ownerId", "recycledAt", "cardDefinitionId");
