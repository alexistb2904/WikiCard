CREATE INDEX "User_status_wins_xp_idx" ON "User"("status", "wins" DESC, "xp" DESC);
CREATE INDEX "CardInstance_ownerId_mintedAt_id_idx" ON "CardInstance"("ownerId", "mintedAt" DESC, "id");
CREATE INDEX "QuestProgress_userId_status_updatedAt_idx" ON "QuestProgress"("userId", "status", "updatedAt" DESC);
CREATE INDEX "Guild_active_power_xp_idx" ON "Guild"("active", "power" DESC, "xp" DESC);
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt" DESC);
