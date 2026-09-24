ALTER TABLE "WikipediaArticle" ADD COLUMN "articleType" TEXT;

CREATE INDEX "WikipediaArticle_articleType_idx" ON "WikipediaArticle"("articleType");
