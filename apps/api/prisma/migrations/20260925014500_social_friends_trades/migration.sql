CREATE TYPE "FriendshipStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');
CREATE TYPE "TradeStatus" AS ENUM ('PENDING_RECIPIENT', 'PENDING_FINAL_CONFIRMATION', 'COMPLETED', 'DECLINED', 'CANCELLED');
CREATE TYPE "TradeSide" AS ENUM ('INITIATOR', 'RECIPIENT');

CREATE TABLE "Friendship" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "requesterId" UUID NOT NULL,
  "addresseeId" UUID NOT NULL,
  "status" "FriendshipStatus" DEFAULT 'PENDING' NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "ProfileShowcaseSlot" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "cardInstanceId" UUID NOT NULL,
  "slot" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "Trade" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "initiatorId" UUID NOT NULL,
  "recipientId" UUID NOT NULL,
  "status" "TradeStatus" DEFAULT 'PENDING_RECIPIENT' NOT NULL,
  "recipientRespondedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "TradeItem" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "tradeId" UUID NOT NULL,
  "offeredById" UUID NOT NULL,
  "cardInstanceId" UUID NOT NULL,
  "side" "TradeSide" NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE UNIQUE INDEX "Friendship_requesterId_addresseeId_key" ON "Friendship"("requesterId", "addresseeId");
CREATE INDEX "Friendship_requesterId_status_updatedAt_idx" ON "Friendship"("requesterId", "status", "updatedAt" DESC);
CREATE INDEX "Friendship_addresseeId_status_updatedAt_idx" ON "Friendship"("addresseeId", "status", "updatedAt" DESC);

CREATE UNIQUE INDEX "ProfileShowcaseSlot_cardInstanceId_key" ON "ProfileShowcaseSlot"("cardInstanceId");
CREATE UNIQUE INDEX "ProfileShowcaseSlot_userId_slot_key" ON "ProfileShowcaseSlot"("userId", "slot");
CREATE INDEX "ProfileShowcaseSlot_userId_slot_idx" ON "ProfileShowcaseSlot"("userId", "slot");

CREATE INDEX "Trade_initiatorId_status_updatedAt_idx" ON "Trade"("initiatorId", "status", "updatedAt" DESC);
CREATE INDEX "Trade_recipientId_status_updatedAt_idx" ON "Trade"("recipientId", "status", "updatedAt" DESC);
CREATE INDEX "Trade_status_updatedAt_idx" ON "Trade"("status", "updatedAt" DESC);

CREATE UNIQUE INDEX "TradeItem_tradeId_cardInstanceId_key" ON "TradeItem"("tradeId", "cardInstanceId");
CREATE INDEX "TradeItem_tradeId_side_idx" ON "TradeItem"("tradeId", "side");
CREATE INDEX "TradeItem_cardInstanceId_createdAt_idx" ON "TradeItem"("cardInstanceId", "createdAt" DESC);

ALTER TABLE "Friendship"
  ADD CONSTRAINT "Friendship_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "Friendship_addresseeId_fkey" FOREIGN KEY ("addresseeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProfileShowcaseSlot"
  ADD CONSTRAINT "ProfileShowcaseSlot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ProfileShowcaseSlot_cardInstanceId_fkey" FOREIGN KEY ("cardInstanceId") REFERENCES "CardInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Trade"
  ADD CONSTRAINT "Trade_initiatorId_fkey" FOREIGN KEY ("initiatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Trade_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TradeItem"
  ADD CONSTRAINT "TradeItem_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "Trade"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "TradeItem_offeredById_fkey" FOREIGN KEY ("offeredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "TradeItem_cardInstanceId_fkey" FOREIGN KEY ("cardInstanceId") REFERENCES "CardInstance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProfileShowcaseSlot" ADD CONSTRAINT "ProfileShowcaseSlot_slot_check" CHECK ("slot" >= 0 AND "slot" < 5);
