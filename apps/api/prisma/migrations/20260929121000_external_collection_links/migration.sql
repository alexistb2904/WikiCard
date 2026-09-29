CREATE TABLE "ExternalCollectionLink" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "issuer" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "subjectUsername" TEXT NOT NULL,
    "lastVerifiedAt" TIMESTAMP(3) NOT NULL,
    "sourceIssuedAt" TIMESTAMP(3) NOT NULL,
    "liveCollectionHash" TEXT NOT NULL,
    "cardCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalCollectionLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ExternalCollectionLink_userId_issuer_subjectId_key"
ON "ExternalCollectionLink"("userId", "issuer", "subjectId");

CREATE INDEX "ExternalCollectionLink_userId_updatedAt_idx"
ON "ExternalCollectionLink"("userId", "updatedAt" DESC);

CREATE INDEX "ExternalCollectionLink_issuer_subjectId_idx"
ON "ExternalCollectionLink"("issuer", "subjectId");

ALTER TABLE "ExternalCollectionLink"
ADD CONSTRAINT "ExternalCollectionLink_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
