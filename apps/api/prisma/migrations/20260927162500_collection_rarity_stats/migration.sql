BEGIN;

LOCK TABLE "CardInstance" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "CardDefinition" IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE "UserCardDefinitionStat" (
    "userId" UUID NOT NULL,
    "cardDefinitionId" UUID NOT NULL,
    "copyCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "UserCardDefinitionStat_pkey" PRIMARY KEY ("userId", "cardDefinitionId"),
    CONSTRAINT "UserCardDefinitionStat_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserCardDefinitionStat_cardDefinitionId_fkey"
        FOREIGN KEY ("cardDefinitionId") REFERENCES "CardDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserCardDefinitionStat_copyCount_check" CHECK ("copyCount" >= 0)
);

CREATE INDEX "UserCardDefinitionStat_cardDefinitionId_userId_idx"
ON "UserCardDefinitionStat"("cardDefinitionId", "userId");

CREATE TABLE "UserCollectionRarityStat" (
    "userId" UUID NOT NULL,
    "rarity" "Rarity" NOT NULL,
    "distinctCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "UserCollectionRarityStat_pkey" PRIMARY KEY ("userId", "rarity"),
    CONSTRAINT "UserCollectionRarityStat_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserCollectionRarityStat_distinctCount_check" CHECK ("distinctCount" >= 0)
);

INSERT INTO "UserCardDefinitionStat" ("userId", "cardDefinitionId", "copyCount")
SELECT
    ci."ownerId",
    ci."cardDefinitionId",
    COUNT(*)::INTEGER
FROM "CardInstance" ci
WHERE ci."recycledAt" IS NULL
GROUP BY ci."ownerId", ci."cardDefinitionId"
ON CONFLICT ("userId", "cardDefinitionId") DO UPDATE
SET "copyCount" = EXCLUDED."copyCount";

INSERT INTO "UserCollectionRarityStat" ("userId", "rarity", "distinctCount")
SELECT
    owned."userId",
    definition."rarity",
    COUNT(*)::INTEGER
FROM "UserCardDefinitionStat" owned
JOIN "CardDefinition" definition
    ON definition."id" = owned."cardDefinitionId"
WHERE owned."copyCount" > 0
  AND definition."active" = TRUE
GROUP BY owned."userId", definition."rarity"
ON CONFLICT ("userId", "rarity") DO UPDATE
SET "distinctCount" = EXCLUDED."distinctCount";

CREATE OR REPLACE FUNCTION "wikicard_adjust_collection_rarity_stat"(
    p_user_id UUID,
    p_rarity "Rarity",
    p_delta INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
BEGIN
    IF p_delta = 0 THEN
        RETURN;
    END IF;

    IF p_delta > 0 THEN
        INSERT INTO "UserCollectionRarityStat" ("userId", "rarity", "distinctCount")
        VALUES (p_user_id, p_rarity, p_delta)
        ON CONFLICT ("userId", "rarity") DO UPDATE
        SET "distinctCount" = "UserCollectionRarityStat"."distinctCount" + p_delta;
        RETURN;
    END IF;

    UPDATE "UserCollectionRarityStat"
    SET "distinctCount" = GREATEST(0, "distinctCount" + p_delta)
    WHERE "userId" = p_user_id
      AND "rarity" = p_rarity;

    DELETE FROM "UserCollectionRarityStat"
    WHERE "userId" = p_user_id
      AND "rarity" = p_rarity
      AND "distinctCount" = 0;
END;
$$;

CREATE OR REPLACE FUNCTION "wikicard_adjust_user_card_definition_stat"(
    p_user_id UUID,
    p_card_definition_id UUID,
    p_delta INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_copy_count INTEGER;
    v_rarity "Rarity";
    v_active BOOLEAN;
BEGIN
    IF p_delta = 1 THEN
        INSERT INTO "UserCardDefinitionStat" ("userId", "cardDefinitionId", "copyCount")
        VALUES (p_user_id, p_card_definition_id, 1)
        ON CONFLICT ("userId", "cardDefinitionId") DO UPDATE
        SET "copyCount" = "UserCardDefinitionStat"."copyCount" + 1
        RETURNING "copyCount" INTO v_copy_count;

        IF v_copy_count = 1 THEN
            SELECT "rarity", "active"
            INTO v_rarity, v_active
            FROM "CardDefinition"
            WHERE "id" = p_card_definition_id;

            IF v_active THEN
                PERFORM "wikicard_adjust_collection_rarity_stat"(p_user_id, v_rarity, 1);
            END IF;
        END IF;

        RETURN;
    END IF;

    IF p_delta = -1 THEN
        UPDATE "UserCardDefinitionStat"
        SET "copyCount" = "copyCount" - 1
        WHERE "userId" = p_user_id
          AND "cardDefinitionId" = p_card_definition_id
          AND "copyCount" > 0
        RETURNING "copyCount" INTO v_copy_count;

        IF NOT FOUND THEN
            RETURN;
        END IF;

        IF v_copy_count = 0 THEN
            SELECT "rarity", "active"
            INTO v_rarity, v_active
            FROM "CardDefinition"
            WHERE "id" = p_card_definition_id;

            IF v_active THEN
                PERFORM "wikicard_adjust_collection_rarity_stat"(p_user_id, v_rarity, -1);
            END IF;

            DELETE FROM "UserCardDefinitionStat"
            WHERE "userId" = p_user_id
              AND "cardDefinitionId" = p_card_definition_id
              AND "copyCount" = 0;
        END IF;

        RETURN;
    END IF;

    RAISE EXCEPTION 'collection stat delta must be +1 or -1';
END;
$$;

CREATE OR REPLACE FUNCTION "wikicard_track_card_instance_collection_stat"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW."recycledAt" IS NULL THEN
            PERFORM "wikicard_adjust_user_card_definition_stat"(
                NEW."ownerId",
                NEW."cardDefinitionId",
                1
            );
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        IF OLD."recycledAt" IS NULL THEN
            PERFORM "wikicard_adjust_user_card_definition_stat"(
                OLD."ownerId",
                OLD."cardDefinitionId",
                -1
            );
        END IF;
        RETURN OLD;
    END IF;

    IF OLD."recycledAt" IS NULL
       AND (
            NEW."recycledAt" IS NOT NULL
            OR OLD."ownerId" IS DISTINCT FROM NEW."ownerId"
            OR OLD."cardDefinitionId" IS DISTINCT FROM NEW."cardDefinitionId"
       ) THEN
        PERFORM "wikicard_adjust_user_card_definition_stat"(
            OLD."ownerId",
            OLD."cardDefinitionId",
            -1
        );
    END IF;

    IF NEW."recycledAt" IS NULL
       AND (
            OLD."recycledAt" IS NOT NULL
            OR OLD."ownerId" IS DISTINCT FROM NEW."ownerId"
            OR OLD."cardDefinitionId" IS DISTINCT FROM NEW."cardDefinitionId"
       ) THEN
        PERFORM "wikicard_adjust_user_card_definition_stat"(
            NEW."ownerId",
            NEW."cardDefinitionId",
            1
        );
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "CardInstance_collection_stat_insert"
AFTER INSERT ON "CardInstance"
FOR EACH ROW
EXECUTE FUNCTION "wikicard_track_card_instance_collection_stat"();

CREATE TRIGGER "CardInstance_collection_stat_update"
AFTER UPDATE OF "ownerId", "cardDefinitionId", "recycledAt" ON "CardInstance"
FOR EACH ROW
EXECUTE FUNCTION "wikicard_track_card_instance_collection_stat"();

CREATE TRIGGER "CardInstance_collection_stat_delete"
AFTER DELETE ON "CardInstance"
FOR EACH ROW
EXECUTE FUNCTION "wikicard_track_card_instance_collection_stat"();

CREATE OR REPLACE FUNCTION "wikicard_reclassify_card_definition_collection_stats"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD."active" THEN
            UPDATE "UserCollectionRarityStat" stat
            SET "distinctCount" = GREATEST(0, stat."distinctCount" - 1)
            FROM "UserCardDefinitionStat" owned
            WHERE owned."cardDefinitionId" = OLD."id"
              AND owned."copyCount" > 0
              AND stat."userId" = owned."userId"
              AND stat."rarity" = OLD."rarity";

            DELETE FROM "UserCollectionRarityStat" stat
            USING "UserCardDefinitionStat" owned
            WHERE owned."cardDefinitionId" = OLD."id"
              AND owned."copyCount" > 0
              AND stat."userId" = owned."userId"
              AND stat."rarity" = OLD."rarity"
              AND stat."distinctCount" = 0;
        END IF;
        RETURN OLD;
    END IF;

    IF OLD."active" IS NOT DISTINCT FROM NEW."active"
       AND OLD."rarity" IS NOT DISTINCT FROM NEW."rarity" THEN
        RETURN NEW;
    END IF;

    IF OLD."active" THEN
        UPDATE "UserCollectionRarityStat" stat
        SET "distinctCount" = GREATEST(0, stat."distinctCount" - 1)
        FROM "UserCardDefinitionStat" owned
        WHERE owned."cardDefinitionId" = OLD."id"
          AND owned."copyCount" > 0
          AND stat."userId" = owned."userId"
          AND stat."rarity" = OLD."rarity";

        DELETE FROM "UserCollectionRarityStat" stat
        USING "UserCardDefinitionStat" owned
        WHERE owned."cardDefinitionId" = OLD."id"
          AND owned."copyCount" > 0
          AND stat."userId" = owned."userId"
          AND stat."rarity" = OLD."rarity"
          AND stat."distinctCount" = 0;
    END IF;

    IF NEW."active" THEN
        INSERT INTO "UserCollectionRarityStat" ("userId", "rarity", "distinctCount")
        SELECT owned."userId", NEW."rarity", 1
        FROM "UserCardDefinitionStat" owned
        WHERE owned."cardDefinitionId" = NEW."id"
          AND owned."copyCount" > 0
        ON CONFLICT ("userId", "rarity") DO UPDATE
        SET "distinctCount" = "UserCollectionRarityStat"."distinctCount" + 1;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "CardDefinition_collection_stat_reclassify"
AFTER UPDATE OF "rarity", "active" ON "CardDefinition"
FOR EACH ROW
EXECUTE FUNCTION "wikicard_reclassify_card_definition_collection_stats"();

CREATE TRIGGER "CardDefinition_collection_stat_delete"
BEFORE DELETE ON "CardDefinition"
FOR EACH ROW
EXECUTE FUNCTION "wikicard_reclassify_card_definition_collection_stats"();

COMMIT;
