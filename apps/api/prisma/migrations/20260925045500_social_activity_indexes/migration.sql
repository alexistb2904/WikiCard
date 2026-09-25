CREATE INDEX "Friendship_requesterId_updatedAt_idx" ON "Friendship"("requesterId", "updatedAt" DESC);
CREATE INDEX "Friendship_addresseeId_updatedAt_idx" ON "Friendship"("addresseeId", "updatedAt" DESC);
CREATE INDEX "Trade_initiatorId_updatedAt_idx" ON "Trade"("initiatorId", "updatedAt" DESC);
CREATE INDEX "Trade_recipientId_updatedAt_idx" ON "Trade"("recipientId", "updatedAt" DESC);
