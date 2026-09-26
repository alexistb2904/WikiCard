ALTER TABLE "Battle"
  ADD COLUMN "currentTurn" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "turnDeadline" TIMESTAMP(3);

ALTER TABLE "BattlePlayer"
  ADD COLUMN "focus" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "afkStreak" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "arenaDeck" JSONB;

CREATE TABLE "BattleArenaAction" (
  "id" UUID NOT NULL,
  "battleId" UUID NOT NULL,
  "turn" INTEGER NOT NULL,
  "userId" UUID NOT NULL,
  "cardInstanceId" UUID NOT NULL,
  "zone" TEXT NOT NULL,
  "focusType" TEXT,
  "moveCardInstanceId" UUID,
  "moveTo" TEXT,
  "automatic" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BattleArenaAction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "BattleArenaScout" (
  "id" UUID NOT NULL,
  "battleId" UUID NOT NULL,
  "turn" INTEGER NOT NULL,
  "userId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BattleArenaScout_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Battle_status_turnDeadline_idx" ON "Battle"("status", "turnDeadline");
CREATE UNIQUE INDEX "BattleArenaAction_battleId_turn_userId_key" ON "BattleArenaAction"("battleId", "turn", "userId");
CREATE INDEX "BattleArenaAction_battleId_turn_idx" ON "BattleArenaAction"("battleId", "turn");
CREATE UNIQUE INDEX "BattleArenaScout_battleId_turn_userId_key" ON "BattleArenaScout"("battleId", "turn", "userId");
ALTER TABLE "BattleArenaAction" ADD CONSTRAINT "BattleArenaAction_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BattleArenaScout" ADD CONSTRAINT "BattleArenaScout_battleId_fkey" FOREIGN KEY ("battleId") REFERENCES "Battle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
