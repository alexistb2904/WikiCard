ALTER TABLE "BattlePlayer" DROP CONSTRAINT "BattlePlayer_deckId_fkey";

ALTER TABLE "BattlePlayer" ALTER COLUMN "deckId" DROP NOT NULL;

ALTER TABLE "BattlePlayer"
ADD CONSTRAINT "BattlePlayer_deckId_fkey"
FOREIGN KEY ("deckId") REFERENCES "Deck"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
