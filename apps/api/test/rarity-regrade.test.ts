import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { RARITY_ENGINE_VERSION } from "@wikicard/shared";
import { prisma } from "../src/lib/prisma.js";
import { regradeStoredCard } from "../src/services/rarity-regrade.service.js";

test("regrading stored signals updates rarity without replacing admin overrides", async () => {
  const suffix = randomUUID().slice(0, 8);
  const pageId = BigInt(Date.now()) * 10_000n + BigInt(Math.floor(Math.random() * 1000));
  const article = await prisma.wikipediaArticle.create({
    data: {
      pageId, title: `Regrade ${suffix}`, normalizedTitle: `regrade ${suffix}`,
      url: `https://fr.wikipedia.org/wiki/Regrade_${suffix}`,
      description: "Article avec description et signaux enregistrés.",
      extract: "Article avec description et signaux enregistrés sur Wikipédia pour permettre un reclassement vérifiable.",
      articleLength: 30_000, avgDailyViews90d: 8_000, avgDailyViews365d: 7_000,
      viewsStdDev90d: 800, incomingLinks: 2_000, referenceCount: 80, languageCount: 60,
      wikidataSitelinks: 90, ageDays: 4_000, franceRelevance: .6,
      culturalSignal: .4, historicalSignal: .4, internetSignal: .1,
      uniquenessSignal: .4, qualitySignal: .7, hydratedAt: new Date(),
    },
  });
  const card = await prisma.cardDefinition.create({
    data: {
      wikipediaArticleId: article.id, rarity: "COMMON", rarityScore: .1,
      rarityVersion: "rarity-fr-v1", rarityFactors: {},
      attack: 500, defense: 500, power: 500, statsVersion: "stats-fr-v1",
      baseValue: 100n, marketValue: 100n, rarityOverride: "COMMON", attackOverride: 777,
    },
  });
  try {
    assert.equal(await regradeStoredCard(card.id), true);
    const updated = await prisma.cardDefinition.findUniqueOrThrow({ where: { id: card.id } });
    assert.equal(updated.rarityVersion, RARITY_ENGINE_VERSION);
    assert.ok(updated.rarityScore > .1);
    assert.equal(updated.rarity, "COMMON");
    assert.equal(updated.rarityOverride, "COMMON");
    assert.equal(updated.attack, 777);
    assert.equal(await regradeStoredCard(card.id), false);
  } finally {
    await prisma.cardDefinition.delete({ where: { id: card.id } });
    await prisma.wikipediaArticle.delete({ where: { id: article.id } });
  }
});
