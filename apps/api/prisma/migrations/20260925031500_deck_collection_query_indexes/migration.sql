CREATE INDEX "CardDefinition_rarityScore_idx" ON "CardDefinition"("rarityScore" DESC);
CREATE INDEX "CardDefinition_attack_idx" ON "CardDefinition"("attack" DESC);
CREATE INDEX "CardDefinition_defense_idx" ON "CardDefinition"("defense" DESC);
CREATE INDEX "CardInstance_ownerId_status_mintedAt_idx" ON "CardInstance"("ownerId", "status", "mintedAt" DESC);
