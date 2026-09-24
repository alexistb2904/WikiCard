import { calculateCardStats, calculateRarity, CARD_STATS_ENGINE_VERSION, RARITY_ENGINE_VERSION, type ArticleSignals } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";

export const RARITY_REGRADE_BATCH_SIZE = 100;

export async function regradeStoredCard(id: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CardDefinition" WHERE id = ${id}::uuid FOR UPDATE`;
    const card = await tx.cardDefinition.findUnique({ where: { id }, include: { article: true } });
    if (!card?.article.hydratedAt || card.rarityVersion === RARITY_ENGINE_VERSION) return false;

    const article = card.article;
    const signals: ArticleSignals = {
      avgDailyViews90d: article.avgDailyViews90d,
      avgDailyViews365d: article.avgDailyViews365d,
      viewsStdDev90d: article.viewsStdDev90d,
      articleLength: article.articleLength,
      languageCount: article.languageCount,
      incomingLinks: article.incomingLinks,
      referenceCount: article.referenceCount,
      categoryCount: Array.isArray(article.categories) ? article.categories.length : 0,
      ageDays: article.ageDays,
      wikidataSitelinks: article.wikidataSitelinks,
      franceRelevance: article.franceRelevance,
      culturalSignal: article.culturalSignal,
      historicalSignal: article.historicalSignal,
      internetSignal: article.internetSignal,
      uniquenessSignal: article.uniquenessSignal,
      qualitySignal: article.qualitySignal,
    };
    const rarity = calculateRarity(signals);
    const stats = calculateCardStats(signals, rarity.rarity);
    const attack = card.attackOverride ?? stats.attack;
    const defense = card.defenseOverride ?? stats.defense;
    const power = Math.min(10_000, Math.round(attack * .46 + defense * .46 + (1 - Math.abs(attack - defense) / 10_000) * 800));
    const baseValue = card.baseValueOverride ?? BigInt(Math.max(25, Math.round(50 + rarity.rarityScore * 12_000 + stats.power * .65)));

    await tx.cardDefinition.update({
      where: { id },
      data: {
        rarity: card.rarityOverride ?? rarity.rarity,
        rarityScore: rarity.rarityScore,
        rarityVersion: rarity.rarityVersion,
        rarityFactors: rarity.factors as unknown as Prisma.InputJsonValue,
        attack,
        defense,
        power,
        statsVersion: CARD_STATS_ENGINE_VERSION,
        baseValue,
        marketValue: baseValue,
      },
    });
    return true;
  });
}

export async function regradeStoredCardsBatch(limit = RARITY_REGRADE_BATCH_SIZE): Promise<{ inspected: number; updated: number }> {
  const cards = await prisma.cardDefinition.findMany({
    where: { rarityVersion: { not: RARITY_ENGINE_VERSION }, article: { hydratedAt: { not: null } } },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let updated = 0;
  for (const card of cards) if (await regradeStoredCard(card.id)) updated += 1;
  return { inspected: cards.length, updated };
}
