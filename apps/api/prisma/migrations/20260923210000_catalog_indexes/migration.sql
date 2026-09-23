CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "WikipediaArticle_title_trgm_idx"
ON "WikipediaArticle" USING GIN ("title" gin_trgm_ops);

CREATE INDEX "CardDefinition_active_rarityScore_id_idx"
ON "CardDefinition" ("active", "rarityScore" DESC, "id");

CREATE INDEX "CardDefinition_active_attack_id_idx"
ON "CardDefinition" ("active", "attack" DESC, "id");

CREATE INDEX "CardDefinition_active_defense_id_idx"
ON "CardDefinition" ("active", "defense" DESC, "id");

CREATE INDEX "CardDefinition_active_marketValue_id_idx"
ON "CardDefinition" ("active", "marketValue" DESC, "id");
