ALTER TABLE "Trade"
  ADD COLUMN "initiatorMessage" VARCHAR(500),
  ADD COLUMN "recipientMessage" VARCHAR(500);

CREATE TABLE "FriendMessage" (
  "id" UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
  "senderId" UUID NOT NULL,
  "recipientId" UUID NOT NULL,
  "body" VARCHAR(500) NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX "FriendMessage_senderId_recipientId_createdAt_idx"
  ON "FriendMessage"("senderId", "recipientId", "createdAt" DESC);

CREATE INDEX "FriendMessage_recipientId_senderId_createdAt_idx"
  ON "FriendMessage"("recipientId", "senderId", "createdAt" DESC);

CREATE INDEX "FriendMessage_createdAt_idx"
  ON "FriendMessage"("createdAt");

ALTER TABLE "FriendMessage"
  ADD CONSTRAINT "FriendMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "FriendMessage_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
