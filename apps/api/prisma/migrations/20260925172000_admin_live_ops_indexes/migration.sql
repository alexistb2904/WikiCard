CREATE INDEX CONCURRENTLY IF NOT EXISTS "WalletTransaction_createdAt_type_idx" ON "WalletTransaction"("createdAt" DESC, "type");
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Auction_createdAt_idx" ON "Auction"("createdAt" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Auction_status_createdAt_idx" ON "Auction"("status", "createdAt" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Auction_status_settledAt_idx" ON "Auction"("status", "settledAt" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "AuctionBid_auctionId_createdAt_idx" ON "AuctionBid"("auctionId", "createdAt" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "AuctionBid_createdAt_idx" ON "AuctionBid"("createdAt" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Battle_createdAt_idx" ON "Battle"("createdAt" DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Battle_status_createdAt_idx" ON "Battle"("status", "createdAt" DESC);
DROP INDEX CONCURRENTLY IF EXISTS "Battle_status_idx";
