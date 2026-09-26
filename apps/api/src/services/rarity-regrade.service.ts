import { calculateCardStats, calculateRarity, CARD_STATS_ENGINE_VERSION, RARITY_ENGINE_VERSION, type ArticleSignals, type Rarity } from "@wikicard/shared";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import { invalidateLibraryCache } from "./catalog-cache.service.js";

export const RARITY_REGRADE_BATCH_SIZE = 100;

export const storedArticleSelect = {
	avgDailyViews90d: true,
	avgDailyViews365d: true,
	viewsStdDev90d: true,
	articleLength: true,
	languageCount: true,
	incomingLinks: true,
	referenceCount: true,
	ageDays: true,
	wikidataSitelinks: true,
	franceRelevance: true,
	culturalSignal: true,
	historicalSignal: true,
	internetSignal: true,
	uniquenessSignal: true,
	qualitySignal: true,
} as const satisfies Prisma.WikipediaArticleSelect;

type StoredArticle = Prisma.WikipediaArticleGetPayload<{ select: typeof storedArticleSelect }>;

export function signalsFromStoredArticle(article: StoredArticle): ArticleSignals {
	return { ...article, categoryCount: 0 };
}

export function computeStoredCardRegrade(card: {
	article: StoredArticle;
	rarityOverride: Rarity | null;
	attackOverride: number | null;
	defenseOverride: number | null;
	baseValueOverride: bigint | null;
}) {
	const signals = signalsFromStoredArticle(card.article);
	const rarity = calculateRarity(signals);
	const stats = calculateCardStats(signals, rarity.rarity);
	const attack = card.attackOverride ?? stats.attack;
	const defense = card.defenseOverride ?? stats.defense;
	const power = Math.min(10_000, Math.round(attack * 0.46 + defense * 0.46 + (1 - Math.abs(attack - defense) / 10_000) * 800));
	const baseValue = card.baseValueOverride ?? BigInt(Math.max(25, Math.round(50 + rarity.rarityScore * 12_000 + stats.power * 0.65)));
	return {
		rarity: card.rarityOverride ?? rarity.rarity,
		rarityScore: rarity.rarityScore,
		rarityVersion: rarity.rarityVersion,
		rarityFactors: rarity.factors as unknown as Prisma.InputJsonValue,
		attack,
		defense,
		power,
		baseValue,
	};
}

export async function regradeStoredCardsBulkBatch(ids: string[]): Promise<number> {
	if (ids.length === 0) return 0;
	if (ids.length > 5_000) throw new Error("A regrade batch cannot exceed 5000 cards");
	const cards = await prisma.cardDefinition.findMany({
		where: { id: { in: ids }, rarityVersion: { not: RARITY_ENGINE_VERSION } },
		select: {
			id: true,
			rarityOverride: true,
			attackOverride: true,
			defenseOverride: true,
			baseValueOverride: true,
			article: { select: storedArticleSelect },
		},
	});
	if (!cards.length) return 0;
	const payload = cards.map((card) => {
		const data = computeStoredCardRegrade(card);
		return {
			id: card.id,
			rarity: data.rarity,
			score: data.rarityScore,
			version: data.rarityVersion,
			factors: data.rarityFactors,
			attack: data.attack,
			defense: data.defense,
			power: data.power,
			base_value: data.baseValue.toString(),
		};
	});
	const updated = await prisma.$executeRaw`
    UPDATE "CardDefinition" AS card
    SET "rarity" = data.rarity::"Rarity",
        "rarityScore" = data.score,
        "rarityVersion" = data.version,
        "rarityFactors" = data.factors,
        "attack" = data.attack,
        "defense" = data.defense,
        "power" = data.power,
        "statsVersion" = ${CARD_STATS_ENGINE_VERSION},
        "marketValue" = CASE WHEN card."marketValue" = card."baseValue" THEN data.base_value ELSE card."marketValue" END,
        "baseValue" = data.base_value,
        "updatedAt" = CURRENT_TIMESTAMP
    FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb) AS data(
      id uuid, rarity text, score double precision, version text, factors jsonb,
      attack integer, defense integer, power integer, base_value bigint
    )
    WHERE card.id = data.id AND card."rarityVersion" <> data.version
  `;
	if (updated > 0) await invalidateLibraryCache();
	return updated;
}
async function regradeStoredCardInternal(id: string): Promise<boolean> {
	return prisma.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM "CardDefinition" WHERE id = ${id}::uuid FOR UPDATE`;
		const card = await tx.cardDefinition.findUnique({ where: { id }, include: { article: true } });
		if (!card || card.rarityVersion === RARITY_ENGINE_VERSION) return false;
		const updated = computeStoredCardRegrade(card);

		await tx.cardDefinition.update({
			where: { id },
			data: {
				rarity: updated.rarity,
				rarityScore: updated.rarityScore,
				rarityVersion: updated.rarityVersion,
				rarityFactors: updated.rarityFactors,
				attack: updated.attack,
				defense: updated.defense,
				power: updated.power,
				statsVersion: CARD_STATS_ENGINE_VERSION,
				baseValue: updated.baseValue,
				marketValue: card.marketValue === card.baseValue ? updated.baseValue : card.marketValue,
			},
		});
		return true;
	});
}

export async function regradeStoredCard(id: string): Promise<boolean> {
	const updated = await regradeStoredCardInternal(id);
	if (updated) await invalidateLibraryCache();
	return updated;
}

export async function regradeStoredCardsBatch(
	limit = RARITY_REGRADE_BATCH_SIZE,
	shouldContinue?: () => Promise<boolean>
): Promise<{ inspected: number; updated: number; stopped?: boolean }> {
	const cards = await prisma.cardDefinition.findMany({
		where: { rarityVersion: { not: RARITY_ENGINE_VERSION }, article: { hydratedAt: { not: null } } },
		select: { id: true },
		orderBy: { createdAt: "asc" },
		take: limit,
	});
	let inspected = 0;
	let updated = 0;
	for (const card of cards) {
		if (shouldContinue && !(await shouldContinue())) {
			if (updated > 0) await invalidateLibraryCache();
			return { inspected, updated, stopped: true };
		}
		inspected += 1;
		if (await regradeStoredCardInternal(card.id)) updated += 1;
	}
	if (updated > 0) await invalidateLibraryCache();
	return { inspected, updated };
}
