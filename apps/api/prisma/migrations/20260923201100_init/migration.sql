-- WikiCard initial PostgreSQL schema
-- Generated from prisma/schema.prisma for the initial production baseline.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TYPE "UserRole" AS ENUM ('USER', 'VIP', 'ADMIN');

CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'BANNED', 'DELETED');

CREATE TYPE "Rarity" AS ENUM ('BASIC', 'COMMON', 'ULTRA_COMMON', 'RARE', 'ULTRA_RARE', 'LEGENDARY', 'MYTHIC');

CREATE TYPE "CardInstanceStatus" AS ENUM ('AVAILABLE', 'IN_DECK', 'IN_AUCTION', 'LOCKED');

CREATE TYPE "WalletTransactionType" AS ENUM ('QUEST_REWARD', 'BATTLE_REWARD', 'AUCTION_HOLD', 'AUCTION_RELEASE', 'AUCTION_PURCHASE', 'AUCTION_SALE', 'ADMIN_GRANT', 'ADMIN_REMOVE', 'ACHIEVEMENT_REWARD', 'SYSTEM_REWARD');

CREATE TYPE "AuctionStatus" AS ENUM ('ACTIVE', 'ENDED', 'CANCELLED', 'SETTLED');

CREATE TYPE "BattleStatus" AS ENUM ('PENDING', 'ACCEPTED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'FORFEITED');

CREATE TYPE "GuildRole" AS ENUM ('OWNER', 'OFFICER', 'MEMBER');

CREATE TYPE "GuildInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED');

CREATE TYPE "QuestCadence" AS ENUM ('DAILY', 'WEEKLY', 'ACHIEVEMENT');

CREATE TYPE "QuestProgressStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'CLAIMED');

CREATE TYPE "PackOpeningStatus" AS ENUM ('OPENED', 'REVEALED');

CREATE TABLE "User" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "username" TEXT NOT NULL UNIQUE,
  "passwordHash" TEXT NOT NULL,
  "role" "UserRole" DEFAULT 'USER' NOT NULL,
  "status" "UserStatus" DEFAULT 'ACTIVE' NOT NULL,
  "avatarUrl" TEXT,
  "emailVerifiedAt" TIMESTAMP(3),
  "xp" INTEGER DEFAULT 0 NOT NULL,
  "level" INTEGER DEFAULT 1 NOT NULL,
  "packCount" INTEGER DEFAULT 5 NOT NULL,
  "lastPackGenerationAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "pityCounter" INTEGER DEFAULT 0 NOT NULL,
  "wins" INTEGER DEFAULT 0 NOT NULL,
  "losses" INTEGER DEFAULT 0 NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "Session" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "accessTokenHash" TEXT NOT NULL UNIQUE,
  "refreshTokenHash" TEXT NOT NULL UNIQUE,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "refreshExpiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "lastSeenAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "ipHash" TEXT,
  "userAgent" TEXT
);

CREATE TABLE "PasswordResetToken" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "tokenHash" TEXT NOT NULL UNIQUE,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "Wallet" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL UNIQUE,
  "balance" BIGINT DEFAULT 0 NOT NULL,
  "version" INTEGER DEFAULT 0 NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "WalletTransaction" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "walletId" UUID NOT NULL,
  "amount" BIGINT NOT NULL,
  "balanceBefore" BIGINT NOT NULL,
  "balanceAfter" BIGINT NOT NULL,
  "type" "WalletTransactionType" NOT NULL,
  "originType" TEXT NOT NULL,
  "originId" TEXT,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "WikipediaArticle" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "pageId" BIGINT NOT NULL UNIQUE,
  "title" TEXT NOT NULL UNIQUE,
  "normalizedTitle" TEXT NOT NULL,
  "description" TEXT,
  "extract" TEXT,
  "url" TEXT NOT NULL,
  "imageUrl" TEXT,
  "wikidataId" TEXT,
  "articleLength" INTEGER DEFAULT 0 NOT NULL,
  "categories" JSONB,
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[] NOT NULL,
  "avgDailyViews90d" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "avgDailyViews365d" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "viewsStdDev90d" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "incomingLinks" INTEGER DEFAULT 0 NOT NULL,
  "referenceCount" INTEGER DEFAULT 0 NOT NULL,
  "languageCount" INTEGER DEFAULT 0 NOT NULL,
  "wikidataSitelinks" INTEGER DEFAULT 0 NOT NULL,
  "ageDays" INTEGER DEFAULT 0 NOT NULL,
  "franceRelevance" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "culturalSignal" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "historicalSignal" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "internetSignal" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "uniquenessSignal" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "qualitySignal" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "rawMetadata" JSONB,
  "cataloguedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "hydratedAt" TIMESTAMP(3),
  "statsUpdatedAt" TIMESTAMP(3)
);

CREATE TABLE "CardDefinition" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "wikipediaArticleId" UUID NOT NULL UNIQUE,
  "rarity" "Rarity" NOT NULL,
  "rarityScore" DOUBLE PRECISION NOT NULL,
  "rarityVersion" TEXT NOT NULL,
  "rarityFactors" JSONB NOT NULL,
  "attack" INTEGER NOT NULL,
  "defense" INTEGER NOT NULL,
  "power" INTEGER NOT NULL,
  "statsVersion" TEXT NOT NULL,
  "baseValue" BIGINT NOT NULL,
  "marketValue" BIGINT NOT NULL,
  "lastPrice" BIGINT,
  "avgPrice24h" BIGINT,
  "avgPrice7d" BIGINT,
  "rarityOverride" "Rarity",
  "attackOverride" INTEGER,
  "defenseOverride" INTEGER,
  "baseValueOverride" BIGINT,
  "imageOverrideUrl" TEXT,
  "active" BOOLEAN DEFAULT TRUE NOT NULL,
  "selectionKey" DOUBLE PRECISION DEFAULT random() NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "CardInstance" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "serialNumber" BIGSERIAL NOT NULL UNIQUE,
  "cardDefinitionId" UUID NOT NULL,
  "ownerId" UUID NOT NULL,
  "status" "CardInstanceStatus" DEFAULT 'AVAILABLE' NOT NULL,
  "favorite" BOOLEAN DEFAULT FALSE NOT NULL,
  "mintedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "PackOpening" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "seed" INTEGER NOT NULL,
  "bestRarity" "Rarity" NOT NULL,
  "status" "PackOpeningStatus" DEFAULT 'OPENED' NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "revealedAt" TIMESTAMP(3)
);

CREATE TABLE "PackOpeningCard" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "packOpeningId" UUID NOT NULL,
  "cardDefinitionId" UUID NOT NULL,
  "cardInstanceId" UUID NOT NULL UNIQUE,
  "position" INTEGER NOT NULL,
  "rarity" "Rarity" NOT NULL,
  UNIQUE ("packOpeningId", "position")
);

CREATE TABLE "Deck" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN DEFAULT FALSE NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  UNIQUE ("userId", "name")
);

CREATE TABLE "DeckCard" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "deckId" UUID NOT NULL,
  "cardInstanceId" UUID NOT NULL UNIQUE,
  "slot" INTEGER NOT NULL,
  UNIQUE ("deckId", "slot")
);

CREATE TABLE "Quest" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "cadence" "QuestCadence" NOT NULL,
  "eventType" TEXT NOT NULL,
  "target" INTEGER NOT NULL,
  "creditReward" BIGINT DEFAULT 0 NOT NULL,
  "xpReward" INTEGER DEFAULT 0 NOT NULL,
  "packReward" INTEGER DEFAULT 0 NOT NULL,
  "active" BOOLEAN DEFAULT TRUE NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "QuestProgress" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "questId" UUID NOT NULL,
  "periodKey" TEXT NOT NULL,
  "progress" INTEGER DEFAULT 0 NOT NULL,
  "status" "QuestProgressStatus" DEFAULT 'ACTIVE' NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "claimedAt" TIMESTAMP(3),
  UNIQUE ("userId", "questId", "periodKey")
);

CREATE TABLE "Auction" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "sellerId" UUID NOT NULL,
  "winnerId" UUID,
  "cardInstanceId" UUID NOT NULL UNIQUE,
  "startingPrice" BIGINT NOT NULL,
  "currentPrice" BIGINT NOT NULL,
  "minimumIncrement" BIGINT NOT NULL,
  "status" "AuctionStatus" DEFAULT 'ACTIVE' NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "extensionCount" INTEGER DEFAULT 0 NOT NULL,
  "version" INTEGER DEFAULT 0 NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "settledAt" TIMESTAMP(3)
);

CREATE TABLE "AuctionBid" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "auctionId" UUID NOT NULL,
  "bidderId" UUID NOT NULL,
  "amount" BIGINT NOT NULL,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "Battle" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "challengerId" UUID NOT NULL,
  "opponentId" UUID NOT NULL,
  "status" "BattleStatus" DEFAULT 'PENDING' NOT NULL,
  "seed" INTEGER NOT NULL,
  "battleEngineVersion" TEXT NOT NULL,
  "challengerScore" INTEGER DEFAULT 0 NOT NULL,
  "opponentScore" INTEGER DEFAULT 0 NOT NULL,
  "winnerId" UUID,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3)
);

CREATE TABLE "BattlePlayer" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "battleId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "deckId" UUID NOT NULL,
  UNIQUE ("battleId", "userId")
);

CREATE TABLE "BattleTurn" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "battleId" UUID NOT NULL,
  "turn" INTEGER NOT NULL,
  "actions" JSONB NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  UNIQUE ("battleId", "turn")
);

CREATE TABLE "Guild" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "ownerId" UUID NOT NULL,
  "name" TEXT NOT NULL UNIQUE,
  "tag" TEXT NOT NULL UNIQUE,
  "description" TEXT,
  "logoUrl" TEXT,
  "level" INTEGER DEFAULT 1 NOT NULL,
  "xp" INTEGER DEFAULT 0 NOT NULL,
  "power" DOUBLE PRECISION DEFAULT 0 NOT NULL,
  "powerVersion" TEXT DEFAULT 'guild-power-v1' NOT NULL,
  "active" BOOLEAN DEFAULT TRUE NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "GuildMember" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "guildId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "role" "GuildRole" DEFAULT 'MEMBER' NOT NULL,
  "joinedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
  UNIQUE ("guildId", "userId"),
  UNIQUE ("userId")
);

CREATE TABLE "GuildInvitation" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "guildId" UUID NOT NULL,
  "inviterId" UUID NOT NULL,
  "inviteeId" UUID NOT NULL,
  "status" "GuildInvitationStatus" DEFAULT 'PENDING' NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "Notification" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "metadata" JSONB,
  "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "GameEvent" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "userId" UUID NOT NULL,
  "eventType" TEXT NOT NULL,
  "amount" INTEGER DEFAULT 1 NOT NULL,
  "idempotencyKey" TEXT NOT NULL UNIQUE,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "AuditLog" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "actorUserId" UUID,
  "action" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT,
  "reason" TEXT,
  "before" JSONB,
  "after" JSONB,
  "metadata" JSONB,
  "requestId" TEXT,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "GameConfig" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "value" JSONB NOT NULL,
  "version" INTEGER DEFAULT 1 NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE "RarityConfig" (
  "rarity" "Rarity" NOT NULL PRIMARY KEY,
  "dropRate" DOUBLE PRECISION NOT NULL,
  "minScore" DOUBLE PRECISION NOT NULL,
  "enabled" BOOLEAN DEFAULT TRUE NOT NULL,
  "updatedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX "User_status_createdAt_idx" ON "User" ("status", "createdAt");
CREATE INDEX "User_role_idx" ON "User" ("role");
CREATE INDEX "Session_userId_revokedAt_idx" ON "Session" ("userId", "revokedAt");
CREATE INDEX "Session_expiresAt_idx" ON "Session" ("expiresAt");
CREATE INDEX "Session_refreshExpiresAt_idx" ON "Session" ("refreshExpiresAt");
CREATE INDEX "PasswordResetToken_userId_expiresAt_idx" ON "PasswordResetToken" ("userId", "expiresAt");
CREATE INDEX "WalletTransaction_walletId_createdAt_idx" ON "WalletTransaction" ("walletId", "createdAt" DESC);
CREATE INDEX "WalletTransaction_originType_originId_idx" ON "WalletTransaction" ("originType", "originId");
CREATE INDEX "WikipediaArticle_normalizedTitle_idx" ON "WikipediaArticle" ("normalizedTitle");
CREATE INDEX "WikipediaArticle_hydratedAt_idx" ON "WikipediaArticle" ("hydratedAt");
CREATE INDEX "WikipediaArticle_avgDailyViews365d_idx" ON "WikipediaArticle" ("avgDailyViews365d" DESC);
CREATE INDEX "CardDefinition_rarity_active_selectionKey_idx" ON "CardDefinition" ("rarity", "active", "selectionKey");
CREATE INDEX "CardDefinition_power_idx" ON "CardDefinition" ("power" DESC);
CREATE INDEX "CardDefinition_marketValue_idx" ON "CardDefinition" ("marketValue" DESC);
CREATE INDEX "CardInstance_ownerId_cardDefinitionId_idx" ON "CardInstance" ("ownerId", "cardDefinitionId");
CREATE INDEX "CardInstance_ownerId_status_idx" ON "CardInstance" ("ownerId", "status");
CREATE INDEX "PackOpening_userId_createdAt_idx" ON "PackOpening" ("userId", "createdAt" DESC);
CREATE INDEX "Deck_userId_active_idx" ON "Deck" ("userId", "active");
CREATE INDEX "QuestProgress_userId_status_idx" ON "QuestProgress" ("userId", "status");
CREATE INDEX "Auction_status_endsAt_idx" ON "Auction" ("status", "endsAt");
CREATE INDEX "Auction_sellerId_createdAt_idx" ON "Auction" ("sellerId", "createdAt" DESC);
CREATE INDEX "AuctionBid_auctionId_amount_idx" ON "AuctionBid" ("auctionId", "amount" DESC);
CREATE INDEX "AuctionBid_bidderId_createdAt_idx" ON "AuctionBid" ("bidderId", "createdAt" DESC);
CREATE INDEX "Battle_challengerId_createdAt_idx" ON "Battle" ("challengerId", "createdAt" DESC);
CREATE INDEX "Battle_opponentId_createdAt_idx" ON "Battle" ("opponentId", "createdAt" DESC);
CREATE INDEX "Battle_status_idx" ON "Battle" ("status");
CREATE INDEX "Guild_power_idx" ON "Guild" ("power" DESC);
CREATE INDEX "GuildMember_guildId_role_idx" ON "GuildMember" ("guildId", "role");
CREATE INDEX "GuildInvitation_inviteeId_status_idx" ON "GuildInvitation" ("inviteeId", "status");
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification" ("userId", "readAt", "createdAt" DESC);
CREATE INDEX "GameEvent_userId_eventType_createdAt_idx" ON "GameEvent" ("userId", "eventType", "createdAt" DESC);
CREATE INDEX "AuditLog_targetType_targetId_createdAt_idx" ON "AuditLog" ("targetType", "targetId", "createdAt" DESC);
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog" ("actorUserId", "createdAt" DESC);
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WalletTransaction" ADD CONSTRAINT "WalletTransaction_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "Wallet" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CardDefinition" ADD CONSTRAINT "CardDefinition_wikipediaArticleId_fkey" FOREIGN KEY ("wikipediaArticleId") REFERENCES "WikipediaArticle" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CardInstance" ADD CONSTRAINT "CardInstance_cardDefinitionId_fkey" FOREIGN KEY ("cardDefinitionId") REFERENCES "CardDefinition" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CardInstance" ADD CONSTRAINT "CardInstance_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PackOpening" ADD CONSTRAINT "PackOpening_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PackOpeningCard" ADD CONSTRAINT "PackOpeningCard_packOpeningId_fkey" FOREIGN KEY ("packOpeningId") REFERENCES "PackOpening" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PackOpeningCard" ADD CONSTRAINT "PackOpeningCard_cardDefinitionId_fkey" FOREIGN KEY ("cardDefinitionId") REFERENCES "CardDefinition" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Deck" ADD CONSTRAINT "Deck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DeckCard" ADD CONSTRAINT "DeckCard_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DeckCard" ADD CONSTRAINT "DeckCard_cardInstanceId_fkey" FOREIGN KEY ("cardInstanceId") REFERENCES "CardInstance" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "QuestProgress" ADD CONSTRAINT "QuestProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestProgress" ADD CONSTRAINT "QuestProgress_questId_fkey" FOREIGN KEY ("questId") REFERENCES "Quest" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Auction" ADD CONSTRAINT "Auction_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Auction" ADD CONSTRAINT "Auction_winnerId_fkey" FOREIGN KEY ("winnerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Auction" ADD CONSTRAINT "Auction_cardInstanceId_fkey" FOREIGN KEY ("cardInstanceId") REFERENCES "CardInstance" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuctionBid" ADD CONSTRAINT "AuctionBid_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuctionBid" ADD CONSTRAINT "AuctionBid_bidderId_fkey" FOREIGN KEY ("bidderId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Battle" ADD CONSTRAINT "Battle_challengerId_fkey" FOREIGN KEY ("challengerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Battle" ADD CONSTRAINT "Battle_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BattlePlayer" ADD CONSTRAINT "BattlePlayer_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BattlePlayer" ADD CONSTRAINT "BattlePlayer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BattlePlayer" ADD CONSTRAINT "BattlePlayer_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BattleTurn" ADD CONSTRAINT "BattleTurn_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Guild" ADD CONSTRAINT "Guild_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GuildMember" ADD CONSTRAINT "GuildMember_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuildMember" ADD CONSTRAINT "GuildMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuildInvitation" ADD CONSTRAINT "GuildInvitation_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuildInvitation" ADD CONSTRAINT "GuildInvitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuildInvitation" ADD CONSTRAINT "GuildInvitation_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GameEvent" ADD CONSTRAINT "GameEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
