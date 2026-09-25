-- Weekly guild competition, community wishlist/gifts, and bonus pack rewards.

ALTER TABLE "User"
ADD COLUMN "bonusPackCount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "GuildWeeklyScore" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guildId" UUID NOT NULL,
    "periodKey" TEXT NOT NULL,
    "victoryPoints" INTEGER NOT NULL DEFAULT 0,
    "victoryCount" INTEGER NOT NULL DEFAULT 0,
    "salePoints" INTEGER NOT NULL DEFAULT 0,
    "saleCount" INTEGER NOT NULL DEFAULT 0,
    "communityPoints" INTEGER NOT NULL DEFAULT 0,
    "communityCount" INTEGER NOT NULL DEFAULT 0,
    "questPoints" INTEGER NOT NULL DEFAULT 0,
    "totalPoints" INTEGER NOT NULL DEFAULT 0,
    "rewardGrantedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuildWeeklyScore_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GuildWeeklyQuestProgress" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guildId" UUID NOT NULL,
    "periodKey" TEXT NOT NULL,
    "questKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "pointsReward" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuildWeeklyQuestProgress_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GuildWishlistItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guildId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "cardDefinitionId" UUID NOT NULL,
    "fulfilledById" UUID,
    "fulfilledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuildWishlistItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GuildCardGift" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guildId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "cardInstanceId" UUID NOT NULL,
    "cardDefinitionId" UUID NOT NULL,
    "wishlistItemId" UUID NOT NULL,
    "dayKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuildCardGift_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GuildPointEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guildId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "periodKey" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GuildPointEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GuildWeeklyScore_guildId_periodKey_key" ON "GuildWeeklyScore"("guildId", "periodKey");
CREATE INDEX "GuildWeeklyScore_periodKey_totalPoints_idx" ON "GuildWeeklyScore"("periodKey", "totalPoints" DESC);

CREATE UNIQUE INDEX "GuildWeeklyQuestProgress_guildId_periodKey_questKey_key"
ON "GuildWeeklyQuestProgress"("guildId", "periodKey", "questKey");
CREATE INDEX "GuildWeeklyQuestProgress_periodKey_guildId_idx"
ON "GuildWeeklyQuestProgress"("periodKey", "guildId");

CREATE INDEX "GuildWishlistItem_guildId_fulfilledAt_createdAt_idx"
ON "GuildWishlistItem"("guildId", "fulfilledAt", "createdAt" DESC);
CREATE INDEX "GuildWishlistItem_userId_fulfilledAt_idx"
ON "GuildWishlistItem"("userId", "fulfilledAt");

CREATE UNIQUE INDEX "GuildCardGift_wishlistItemId_key" ON "GuildCardGift"("wishlistItemId");
CREATE UNIQUE INDEX "GuildCardGift_senderId_dayKey_key" ON "GuildCardGift"("senderId", "dayKey");
CREATE INDEX "GuildCardGift_guildId_createdAt_idx" ON "GuildCardGift"("guildId", "createdAt" DESC);
CREATE INDEX "GuildCardGift_recipientId_createdAt_idx" ON "GuildCardGift"("recipientId", "createdAt" DESC);

CREATE UNIQUE INDEX "GuildPointEvent_idempotencyKey_key" ON "GuildPointEvent"("idempotencyKey");
CREATE INDEX "GuildPointEvent_periodKey_guildId_idx" ON "GuildPointEvent"("periodKey", "guildId");
CREATE INDEX "GuildPointEvent_userId_createdAt_idx" ON "GuildPointEvent"("userId", "createdAt" DESC);

ALTER TABLE "GuildWeeklyScore"
ADD CONSTRAINT "GuildWeeklyScore_guildId_fkey"
FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GuildWeeklyQuestProgress"
ADD CONSTRAINT "GuildWeeklyQuestProgress_guildId_fkey"
FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GuildWishlistItem"
ADD CONSTRAINT "GuildWishlistItem_guildId_fkey"
FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GuildWishlistItem"
ADD CONSTRAINT "GuildWishlistItem_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GuildWishlistItem"
ADD CONSTRAINT "GuildWishlistItem_fulfilledById_fkey"
FOREIGN KEY ("fulfilledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "GuildWishlistItem"
ADD CONSTRAINT "GuildWishlistItem_cardDefinitionId_fkey"
FOREIGN KEY ("cardDefinitionId") REFERENCES "CardDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GuildCardGift"
ADD CONSTRAINT "GuildCardGift_guildId_fkey"
FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GuildCardGift"
ADD CONSTRAINT "GuildCardGift_senderId_fkey"
FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuildCardGift"
ADD CONSTRAINT "GuildCardGift_recipientId_fkey"
FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuildCardGift"
ADD CONSTRAINT "GuildCardGift_cardInstanceId_fkey"
FOREIGN KEY ("cardInstanceId") REFERENCES "CardInstance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuildCardGift"
ADD CONSTRAINT "GuildCardGift_cardDefinitionId_fkey"
FOREIGN KEY ("cardDefinitionId") REFERENCES "CardDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuildCardGift"
ADD CONSTRAINT "GuildCardGift_wishlistItemId_fkey"
FOREIGN KEY ("wishlistItemId") REFERENCES "GuildWishlistItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "GuildPointEvent"
ADD CONSTRAINT "GuildPointEvent_guildId_fkey"
FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GuildPointEvent"
ADD CONSTRAINT "GuildPointEvent_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
