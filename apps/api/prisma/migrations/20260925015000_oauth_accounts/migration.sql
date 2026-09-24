ALTER TABLE "User"
  ADD COLUMN "passwordEnabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "OAuthAccount" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "provider" TEXT NOT NULL,
  "providerAccountId" TEXT NOT NULL,
  "email" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "OAuthAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OAuthAccount_provider_providerAccountId_key"
  ON "OAuthAccount"("provider", "providerAccountId");

CREATE UNIQUE INDEX "OAuthAccount_userId_provider_key"
  ON "OAuthAccount"("userId", "provider");

CREATE INDEX "OAuthAccount_email_idx"
  ON "OAuthAccount"("email");

ALTER TABLE "OAuthAccount"
  ADD CONSTRAINT "OAuthAccount_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
